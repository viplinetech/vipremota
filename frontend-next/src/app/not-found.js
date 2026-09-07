import NotFoundView from '@/components/NotFoundView';
import { getSiteSettings } from '@/lib/api';

export default async function NotFound() {
  const data = await getSiteSettings();
  return <NotFoundView initialSettings={data?.settings || null} />;
}
