import { HubComingPage } from '@/components/hub-coming-page';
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
  return <HubComingPage service="ridelink" />;
}
