import React from 'react';
import { Link } from 'react-router-dom';
import './InfoPage.css';

const PAGE_CONTENT = {
  about: {
    title: 'About Electromart',
    subtitle: 'Genuine electronics, car audio, and home appliances delivered across Kenya with transparent pricing and warranty support.',
    sections: [
      {
        heading: 'Our Promise: 100% Genuine Brands',
        body: 'Every product listed on Electromart is sourced through verified distributors and backed by official manufacturer or store warranties. We eliminate counterfeit anxiety with clear specifications and verified customer reviews.',
      },
      {
        heading: 'Built for Kenyan Shoppers',
        body: 'Pay seamlessly via M-Pesa STK Push or Cash on Delivery, track every order from your profile, and get expert product guidance before you buy.',
      },
      {
        heading: 'Visit or Contact Us',
        bullets: [
          'Location: Electromart HQ, Nairobi, Kenya',
          'Phone / WhatsApp: +254 712 345 678',
          'Email: support@electromart.com',
          'Business Hours: Monday – Saturday, 9:00 AM – 6:00 PM EAT',
        ],
      },
    ],
  },
  shipping: {
    title: 'Shipping, Delivery & Returns',
    subtitle: 'Clear delivery timelines across Nairobi and upcountry Kenya, plus a straightforward 7-day replacement guarantee.',
    sections: [
      {
        heading: 'Delivery Timelines',
        bullets: [
          'Nairobi CBD & Environs: Same-day or next-business-day rider dispatch.',
          'Major Upcountry Towns (Mombasa, Kisumu, Nakuru, Eldoret, Nyeri): 1–3 working days via trusted courier partners.',
          'In-Store Pickup: Collect directly at our Nairobi shop at zero delivery cost.',
        ],
      },
      {
        heading: '7-Day Replacement & Returns Policy',
        body: 'If an electronic item arrives damaged, defective, or different from what you ordered, contact support within 7 days of delivery with your Order ID and original packaging for a priority replacement or refund.',
      },
      {
        heading: 'Warranty Coverage',
        body: 'All eligible electronics carry manufacturer or Electromart warranty protection against factory defects. Keep your digital order receipt in your Profile Order History for quick claim verification.',
      },
    ],
  },
  faq: {
    title: 'Frequently Asked Questions',
    subtitle: 'Answers to common questions about M-Pesa payments, deliveries, warranties, and tracking orders.',
    sections: [
      {
        heading: 'How does M-Pesa STK Push payment work?',
        body: 'At checkout, enter your Safaricom M-Pesa number (07XXXXXXXX or 01XXXXXXXX). An M-Pesa prompt appears directly on your phone; enter your PIN to confirm. Once Daraja confirms payment, your receipt number is saved automatically to your Order History.',
      },
      {
        heading: 'Can I pay Cash on Delivery?',
        body: 'Yes. Select "Cash on Delivery" at checkout for eligible orders in Nairobi and surrounding areas.',
      },
      {
        heading: 'Where can I track my orders and M-Pesa receipts?',
        body: 'Sign in and open My Profile & Orders from the top account menu. Every order displays its verified total, payment status, fulfillment status, and M-Pesa receipt number.',
      },
      {
        heading: 'Are all products brand new and covered by warranty?',
        body: 'Yes. Unless explicitly marked otherwise on the product page, items are brand new, factory sealed, and backed by warranty support.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Electromart collects, uses, and protects your personal information in line with the Kenya Data Protection Act.',
    sections: [
      {
        heading: 'Information We Collect',
        bullets: [
          'Account details: name, email address, phone number, and delivery address.',
          'Order and payment metadata: purchased items, order totals, and M-Pesa transaction receipt references (we never store your M-Pesa PIN).',
        ],
      },
      {
        heading: 'How We Use Your Information',
        body: 'We use your data strictly to fulfill orders, dispatch deliveries, verify warranty claims, and prevent fraud. We do not sell customer data to third parties.',
      },
      {
        heading: 'Your Rights & Data Requests',
        body: 'You may update your profile details at any time or contact support@electromart.com to request export or deletion of your account data.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Standard terms governing purchases, pricing, warranties, and use of Electromart.',
    sections: [
      {
        heading: 'Pricing & Order Verification',
        body: 'All prices are listed in Kenyan Shillings (KES). Order totals are calculated and verified on our servers against current catalog pricing and stock availability at checkout.',
      },
      {
        heading: 'Payments & Order Confirmation',
        body: 'M-Pesa orders move to Paid status upon verified Safaricom callback confirmation. Unpaid or cancelled M-Pesa prompts do not ship until payment is completed.',
      },
      {
        heading: 'Returns, Cancellations & Warranty',
        body: 'Orders may be cancelled prior to dispatch. Defective-on-arrival items qualify for our 7-day replacement guarantee as detailed on the Shipping & Returns page.',
      },
    ],
  },
};

const InfoPage = ({ pageKey }) => {
  const content = PAGE_CONTENT[pageKey] || PAGE_CONTENT.about;

  return (
    <div className="info-page">
      <div className="info-hero">
        <h1>{content.title}</h1>
        <p className="info-subtitle">{content.subtitle}</p>
      </div>

      <div className="info-sections">
        {content.sections.map((section) => (
          <section key={section.heading} className="info-card">
            <h2>{section.heading}</h2>
            {section.body && <p>{section.body}</p>}
            {section.bullets && (
              <ul>
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="info-cta">
        <Link to="/shop">Browse Electronics</Link>
        <Link to="/profile" className="secondary">View My Orders</Link>
      </div>
    </div>
  );
};

export default InfoPage;
