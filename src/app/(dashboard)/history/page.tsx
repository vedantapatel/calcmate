import { redirect } from 'next/navigation';

export default function HistoryRedirectPage() {
  redirect('/transactions?type=history');
}
