import { LiveView } from "@/components/records/LiveView";
import { publicMetadata } from "@/lib/seo";

export const generateMetadata = () => publicMetadata("live");

export default function Page() {
  return <LiveView />;
}
