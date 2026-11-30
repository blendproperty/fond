import Link from 'next/link';
import { HubShell } from './hub-pages';
import './hub-coming-page.css';

const services = {
  ridelink: {
    title: 'RideLink',
    headline: 'An easier way to get around Midpoint.',
    description: 'We’re bringing e-bikes and e-scooters to Midpoint Hub so it’s easier to get to a meeting, grab lunch or make a quick trip across the precinct.',
    imageAlt: 'Concept image of an electric bicycle and scooter parked at an office precinct',
    imageSize: { width: 1400, height: 933 },
  },
  'car-wash': {
    title: 'Car Wash',
    headline: 'A clean car while you work.',
    description: 'We’re bringing a car wash to Midpoint so you can get your car cleaned while you’re at the office and save yourself a separate trip.',
    imageAlt: 'A car being washed by hand',
    imageSize: { width: 1254, height: 1254 },
  },
  suites: {
    title: 'The Suites',
    headline: 'Stay close to work.',
    description: 'We’re creating corporate accommodation at Midpoint to give visiting colleagues and business guests a place to stay close to the office and their meetings.',
    imageAlt: 'Bedroom with a desk and a large window',
    imageSize: { width: 1170, height: 780 },
  },
};

export function HubComingPage({ service }: { service: keyof typeof services }) {
  const { title, headline, description, imageAlt, imageSize } = services[service];

  return (
    <HubShell wide mood="home">
      <section className="hub-coming-page" aria-labelledby="hub-coming-title">
        <div className="hub-coming-copy">
          <p className="hub-coming-status">Coming soon</p>
          <h1 id="hub-coming-title">{title}</h1>
          <p className="hub-coming-headline">{headline}</p>
          <p className="hub-coming-description">{description}</p>
        </div>
        <img
          className="hub-coming-photo"
          src={`/hub-assets/tile-${service}.webp`}
          alt={imageAlt}
          width={imageSize.width}
          height={imageSize.height}
        />
        <Link className="hub-primary hub-coming-return" href="/hub">Explore Midpoint</Link>
      </section>
    </HubShell>
  );
}
