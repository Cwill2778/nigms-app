import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve('dist');
const BASE_URL = 'https://www.naileditpropertysolutions.com';

const ROUTES = [
  {
    route: '/',
    title: 'Premium Property Solutions | Rome & Floyd County, GA',
    description: 'Nailed It Property Solutions keeps homes ready, repairs reliable, and property history protected in Rome & Floyd County, GA.',
    h1: 'Premium Property Solutions in Rome & Floyd County, Georgia',
    body: 'Preventative maintenance subscriptions, residential repairs, appliance diagnostics, and 24/7 emergency response. Call (706) 237-8184.',
  },
  {
    route: '/services',
    title: 'Property Maintenance & Repair Services | Nailed It Property Solutions',
    description: 'Comprehensive property solutions in Rome, GA. Residential repairs, appliance diagnostics, and 24/7 emergency maintenance.',
    h1: 'Our Property Maintenance & Repair Services',
    body: 'Explore residential repairs, appliance diagnostics, 24/7 emergency dispatch, and monthly maintenance plans in Rome, GA.',
  },
  {
    route: '/services/residential-repairs',
    title: 'Handyman & Residential Repairs in Rome, GA | Nailed It Property Solutions',
    description: 'From drywall patching to deck repairs, get reliable, flat-rate residential repair services in Rome, GA. Free photo estimates.',
    h1: 'Complete Residential Repairs for Rome Homeowners',
    body: 'Carpentry, deck restoration, drywall and paint, doors and windows, and general handyman services with transparent flat-rate pricing. Free photo estimates; $100 onsite diagnostic credited 100% toward completed work.',
    serviceType: 'Residential Home Repairs & Handyman Services',
  },
  {
    route: '/services/appliance-repair',
    title: 'Appliance Repair Rome, GA | Nailed It Property Solutions',
    description: 'Fast and dependable appliance repair in Rome, GA. We fix refrigerators, ovens, washers, dryers, and more.',
    h1: 'Fast, Reliable Appliance Diagnostics and Repair',
    body: 'Kitchen, laundry, and utility appliance diagnostics and repair across Rome and Floyd County, Georgia. $100 onsite diagnostic credited 100% toward completed repairs.',
    serviceType: 'Appliance Diagnostics and Repair',
  },
  {
    route: '/services/emergency-maintenance',
    title: '24/7 Emergency Home Maintenance Rome, GA | Nailed It Property Solutions',
    description: 'Urgent property issue? Nailed It Property Solutions provides rapid 24/7 emergency repairs in Rome, GA.',
    h1: 'Rapid Response When Things Go Wrong',
    body: '24/7 emergency dispatch for active plumbing leaks, critical appliance failures, and compromised doors or locks. Call (706) 237-8184.',
    serviceType: '24/7 Emergency Property Maintenance',
  },
  {
    route: '/maintenance-plans',
    title: 'Home Maintenance Plans Rome, GA | Nailed It Property Solutions',
    description: 'Explore flat-rate home maintenance subscriptions starting at $49/mo and discounted pre-purchased labor blocks in Rome & Floyd County, GA.',
    h1: 'Stop Chasing Repairs. Start Protecting Your Property.',
    body: 'Core Tier ($49/mo), Advanced Tier ($129/mo), Premier Tier ($199/mo), and 5-hr, 10-hr, and 20-hr Discounted Labor Blocks.',
    serviceType: 'Preventative Home Maintenance Subscriptions',
  },
  {
    route: '/landlords',
    title: 'Landlord & Rental Turnover Maintenance Rome, GA | Nailed It Property Solutions',
    description: 'Flat-rate rental turnovers, tenant repair dispatch, COI documentation, and multi-property maintenance plans for Rome & Floyd County landlords.',
    h1: 'Portfolio Management Without the Headache',
    body: 'Make-ready rental turnovers, direct tenant scheduling, Certificates of Insurance (COI), and verified condition logs via The Vault.',
    serviceType: 'Landlord Maintenance & Rental Turnovers',
  },
  {
    route: '/name-your-price',
    title: 'Budget Estimator | Nailed It Property Solutions Rome, GA',
    description: 'Submit your home repair or property maintenance project and target budget ($175–$2,500) in Rome & Floyd County, GA.',
    h1: 'Budget Estimator',
    body: 'Describe what you need fixed, set your budget between $175 and $2,500, and get an honest response within 2 business hours.',
  },
  {
    route: '/what-we-do',
    title: 'What We Do | Nailed It Property Solutions',
    description: 'Preventative maintenance subscriptions, discounted labor blocks, verified service logs, and specialized home repair services in Rome, GA.',
    h1: 'What We Do',
    body: 'Preventative maintenance, discounted labor blocks, verified upkeep records, and specialized property services.',
  },
  {
    route: '/about',
    title: 'About Nailed It Property Solutions | Insured & Trusted Rome Property Maintenance',
    description: 'Discover why Rome & Floyd County, GA trusts Nailed It Property Solutions LLC for insured, transparent home repairs and property maintenance.',
    h1: 'About Nailed It Property Solutions',
    body: 'Led by Charles Willis, Owner & Field Operations. Insured ($1M CGL + E&O) and backed by a 90-day workmanship warranty.',
  },
  {
    route: '/reviews',
    title: 'Client Reviews | Rome GA Property Maintenance | Nailed It',
    description: 'Read what Rome homeowners and landlords have to say about Nailed It Property Solutions.',
    h1: 'What Our Clients Say',
    body: 'Real feedback from homeowners and landlords across Rome and Floyd County, Georgia.',
  },
  {
    route: '/review',
    title: 'Share Your Feedback | Nailed It Property Solutions (Rome, GA)',
    description: 'Rate your recent visit with Nailed It Property Solutions in Rome & Floyd County, GA. Share a Google review or send direct feedback to Charles Willis.',
    h1: 'How did Nailed It Property Solutions do on your recent visit?',
    body: 'Rate your recent property maintenance or repair visit in Rome & Floyd County, GA. Share a Google review or send direct feedback to Charles Willis.',
  },
  {
    route: '/faq',
    title: 'FAQ | Nailed It Property Solutions | Rome, GA',
    description: 'Find answers to common questions about estimates, maintenance subscriptions, our Budget Estimator, and our Rome, GA service area.',
    h1: 'Frequently Asked Questions',
    body: 'Answers on estimates, emergency response, verified service logs, and maintenance plans.',
  },
  {
    route: '/careers',
    title: 'Careers | Join the Nailed It Property Solutions Team | Rome, GA',
    description: 'Join Nailed It Property Solutions in Rome, GA. Apply today for field technician, maintenance specialist, and office roles.',
    h1: 'Join Our Team',
    body: 'Explore open positions in Rome, GA and apply online.',
  },
  {
    route: '/contact',
    title: 'Contact Nailed It Property Solutions | Book a Service',
    description: 'Reach out to Nailed It Property Solutions for estimates, emergency repairs, or maintenance subscriptions in Rome, GA.',
    h1: "Let's Get To Work.",
    body: 'Call (706) 237-8184 or email info@naileditpropertysolutions.com. Mon-Fri 7:00 a.m.-7:00 p.m., Sat-Sun 12:00 p.m.-5:00 p.m.',
  },
  {
    route: '/horselegcreek',
    title: 'Horseleg Creek Resident Offer | Nailed It Property Solutions',
    description: 'Exclusive $50 off final bill offer for Horseleg Creek homeowners in Rome, GA.',
    h1: 'Horseleg Creek Resident Offer',
    body: 'Build your punch-list and claim $50 off your final bill with code HORSELEG50.',
  },
  {
    route: '/winter-freeze-prep',
    title: '$139 Winter Freeze-Prep Flat-Rate Visit | Nailed It Property Solutions (Rome, GA)',
    description: 'Seasonal Winter Freeze-Prep flat-rate visit for $139 in Rome & Floyd County, GA. Includes hose-bib & freeze covers, door weatherstripping, crawlspace pipe check, and smoke/CO test + Vault log.',
    h1: 'Winter Freeze-Prep — $139 Flat-Rate Visit',
    body: 'Seasonal Special (Nov - Jan): Hose-Bib & Freeze Covers, Door Weatherstripping, Crawlspace Pipe Check, and Smoke/CO Test + Vault Log in Rome & Floyd County, GA.',
    serviceType: 'Seasonal Winter Freeze-Prep Home Maintenance ($139 Flat-Rate Visit)',
  },
  {
    route: '/privacy',
    title: 'Privacy Policy | Nailed It Property Solutions',
    description: 'Review the privacy policy and data security practices of Nailed It Property Solutions LLC in Rome, GA.',
    h1: 'Privacy Policy',
    body: 'How Nailed It Property Solutions LLC protects your personal, property, and billing information.',
  },
  {
    route: '/accessibility',
    title: 'Accessibility Statement | Nailed It Property Solutions',
    description: 'Nailed It Property Solutions LLC is committed to WCAG 2.1 Level AA digital accessibility for all Rome & Floyd County visitors.',
    h1: 'Accessibility Statement',
    body: 'Commitment to WCAG 2.1 Level AA accessibility. Call (706) 237-8184 or email info@naileditpropertysolutions.com for assistance.',
  },
  {
    route: '/terms',
    title: 'Terms of Use & Policy Updates | Nailed It Property Solutions',
    description: 'Review the terms of use, service policies, warranty disclosures, and legal terms for Nailed It Property Solutions in Rome, GA.',
    h1: 'Terms & Policies',
    body: 'General website terms, account terms, service and cancellation policies, workmanship warranty, and Name Your Price terms.',
  },
];

const templatePath = path.join(DIST_DIR, 'index.html');
if (!fs.existsSync(templatePath)) {
  console.error('dist/index.html not found. Run vite build first.');
  process.exit(1);
}

const template = fs.readFileSync(templatePath, 'utf8');

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

for (const page of ROUTES) {
  const cleanRoute = page.route === '/' ? '' : page.route;
  const canonical = `${BASE_URL}${cleanRoute}`;

  let html = template
    .replace(/<title>.*?<\/title>/s, `<title>${escapeHtml(page.title)}</title>`)
    .replace(
      /<meta name="description" content=".*?"\s*\/>/,
      `<meta name="description" content="${escapeHtml(page.description)}" />`
    )
    .replace(
      /<link rel="canonical" href=".*?"\s*\/>/,
      `<link rel="canonical" href="${canonical}" />`
    )
    .replace(
      /<meta property="og:title" content=".*?"\s*\/>/,
      `<meta property="og:title" content="${escapeHtml(page.title)}" />`
    )
    .replace(
      /<meta property="og:description" content=".*?"\s*\/>/,
      `<meta property="og:description" content="${escapeHtml(page.description)}" />`
    )
    .replace(
      /<meta property="og:url" content=".*?"\s*\/>/,
      `<meta property="og:url" content="${canonical}" />`
    )
    .replace(
      /<meta name="twitter:title" content=".*?"\s*\/>/,
      `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`
    )
    .replace(
      /<meta name="twitter:description" content=".*?"\s*\/>/,
      `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root"><main style="background:#0A0A0A;color:#FDFBF7;padding:48px 16px;font-family:sans-serif;max-width:960px;margin:0 auto;"><h1>${escapeHtml(page.h1)}</h1><p>${escapeHtml(page.body)}</p><p>Phone: (706) 237-8184 | Email: info@naileditpropertysolutions.com | Rome &amp; Floyd County, GA</p></main></div>`
    );

  if (page.serviceType) {
    const serviceSchema = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Service',
      serviceType: page.serviceType,
      provider: {
        '@type': 'HomeAndConstructionBusiness',
        name: 'Nailed It Property Solutions LLC',
        telephone: '+1-706-237-8184',
        url: BASE_URL,
      },
      areaServed: {
        '@type': 'AdministrativeArea',
        name: 'Rome and Floyd County, GA',
      },
      description: page.description,
      url: canonical,
    });
    html = html.replace('</head>', `<script type="application/ld+json">${serviceSchema}</script>\n</head>`);
  }

  if (page.route === '/') {
    fs.writeFileSync(templatePath, html, 'utf8');
  } else {
    const outDir = path.join(DIST_DIR, page.route.replace(/^\//, ''));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  }
}

console.log(`Prerendered ${ROUTES.length} static SEO routes into dist/.`);
