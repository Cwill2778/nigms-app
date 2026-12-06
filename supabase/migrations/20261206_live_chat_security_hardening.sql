-- ==============================================================================
-- Migration: 20261206_live_chat_security_hardening.sql
-- Description:
--   1. Add visitor_secret token to public.chat_conversations and backfill
--      existing rows.
--   2. Remove permissive anon/public SELECT/INSERT/UPDATE policies on
--      chat_conversations and chat_messages; lock direct table access to
--      admin_profiles staff (plus authenticated homeowners for their own email).
--   3. Add SECURITY DEFINER RPCs (SET search_path = public) for anonymous
--      visitor chat: start_visitor_chat, get_visitor_chat_messages, and
--      send_visitor_chat_message.
-- ==============================================================================

BEGIN;

-- 1. Add visitor_secret token column to chat_conversations
ALTER TABLE public.chat_conversations
  ADD COLUMN IF NOT EXISTS visitor_secret TEXT DEFAULT encode(gen_random_bytes(24), 'hex');

UPDATE public.chat_conversations
SET visitor_secret = encode(gen_random_bytes(24), 'hex')
WHERE visitor_secret IS NULL;

-- 2. Drop all existing policies on chat_conversations and chat_messages
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('chat_conversations', 'chat_messages')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 3. Staff (admin_profiles) full access on chat_conversations & chat_messages
CREATE POLICY "Staff full access chat_conversations"
  ON public.chat_conversations
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
  );

CREATE POLICY "Staff full access chat_messages"
  ON public.chat_messages
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
  );

-- 4. Authenticated homeowners (Dashboard Support tab) can access only their own email-matched thread
CREATE POLICY "Clients read own chat_conversations"
  ON public.chat_conversations
  FOR SELECT
  TO authenticated
  USING (
    visitor_email IS NOT NULL
    AND LOWER(visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
  );

CREATE POLICY "Clients insert own chat_conversations"
  ON public.chat_conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    visitor_email IS NOT NULL
    AND LOWER(visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
  );

CREATE POLICY "Clients update own chat_conversations"
  ON public.chat_conversations
  FOR UPDATE
  TO authenticated
  USING (
    visitor_email IS NOT NULL
    AND LOWER(visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
  )
  WITH CHECK (
    visitor_email IS NOT NULL
    AND LOWER(visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
  );

CREATE POLICY "Clients read own chat_messages"
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (
    conversation_id IN (
      SELECT c.id
      FROM public.chat_conversations c
      WHERE c.visitor_email IS NOT NULL
        AND LOWER(c.visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
    )
  );

CREATE POLICY "Clients insert own chat_messages"
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender = 'visitor'
    AND conversation_id IN (
      SELECT c.id
      FROM public.chat_conversations c
      WHERE c.visitor_email IS NOT NULL
        AND LOWER(c.visitor_email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
    )
  );

-- 5. SECURITY DEFINER RPCs for anonymous/visitor ChatBubble
CREATE OR REPLACE FUNCTION public.start_visitor_chat(
  p_visitor_name TEXT DEFAULT 'Visitor',
  p_visitor_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv_id UUID;
  v_secret TEXT;
BEGIN
  v_secret := encode(gen_random_bytes(24), 'hex');

  INSERT INTO public.chat_conversations (visitor_name, visitor_email, status, visitor_secret)
  VALUES (
    COALESCE(NULLIF(TRIM(p_visitor_name), ''), 'Visitor'),
    NULLIF(TRIM(p_visitor_email), ''),
    'active',
    v_secret
  )
  RETURNING id INTO v_conv_id;

  INSERT INTO public.chat_messages (conversation_id, sender, message)
  VALUES (
    v_conv_id,
    'admin',
    'Hey! Thanks for reaching out. How can we help you today?'
  );

  RETURN jsonb_build_object(
    'id', v_conv_id,
    'visitor_secret', v_secret
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_visitor_chat_messages(
  p_conversation_id UUID,
  p_secret TEXT
)
RETURNS SETOF public.chat_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_conversation_id IS NULL OR p_secret IS NULL OR TRIM(p_secret) = '' THEN
    RAISE EXCEPTION 'Invalid or expired chat session' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_conversations c
    WHERE c.id = p_conversation_id
      AND c.visitor_secret = p_secret
  ) THEN
    RAISE EXCEPTION 'Invalid or expired chat session' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  SELECT m.*
  FROM public.chat_messages m
  WHERE m.conversation_id = p_conversation_id
  ORDER BY m.created_at ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_visitor_chat_message(
  p_conversation_id UUID,
  p_secret TEXT,
  p_message TEXT
)
RETURNS public.chat_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_msg public.chat_messages;
BEGIN
  IF p_conversation_id IS NULL OR p_secret IS NULL OR TRIM(p_secret) = '' THEN
    RAISE EXCEPTION 'Invalid or expired chat session' USING ERRCODE = 'P0001';
  END IF;

  IF p_message IS NULL OR TRIM(p_message) = '' THEN
    RAISE EXCEPTION 'Message cannot be empty' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_conversations c
    WHERE c.id = p_conversation_id
      AND c.visitor_secret = p_secret
  ) THEN
    RAISE EXCEPTION 'Invalid or expired chat session' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.chat_messages (conversation_id, sender, message)
  VALUES (p_conversation_id, 'visitor', TRIM(p_message))
  RETURNING * INTO v_msg;

  UPDATE public.chat_conversations
  SET updated_at = now()
  WHERE id = p_conversation_id;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.start_visitor_chat(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_visitor_chat(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_visitor_chat_messages(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_visitor_chat_messages(UUID, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.send_visitor_chat_message(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_visitor_chat_message(UUID, TEXT, TEXT) TO anon, authenticated;

COMMIT;
