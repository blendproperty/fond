import Link from 'next/link';
import { HubShell } from '@/components/hub-pages';
import { hubMetadata } from '@/lib/hub-metadata';
import { publicPageMetadata } from '@/lib/public-page-metadata';

export async function generateMetadata() {
  return {
    ...hubMetadata,
    ...await publicPageMetadata(
      '/ridelink',
      'RideLink | Midpoint Hub',
      'E-bikes and e-scooters are coming to Midpoint Hub.',
    ),
  };
}

export default function Page() {
  return (
    <HubShell wide mood="home">
      <section className="hub-landing">
        <p className="hub-eyebrow">COMING SOON / MIDPOINT</p>
        <h1>RideLink</h1>
        <p>E-bikes and e-scooters are coming to Midpoint Hub. RideLink is being developed for short trips around the precinct.</p>
        <img
          src="/hub-assets/tile-ridelink.webp"
          alt="Concept illustration of an electric bicycle and scooter parked at an office precinct"
          width="1400"
          height="933"
          style={{ width: '100%', height: 'auto', borderRadius: 18, margin: '24px 0' }}
        />
        <p>We’re exploring a subscription or a deposit with pay-per-trip pricing. Payments are planned through Netcash. Pricing and launch details will be shared here once confirmed.</p>
        <Link className="hub-primary" href="/hub">Explore Midpoint</Link>
      </section>
    </HubShell>
  );
}
