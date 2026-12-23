import { PlayersView } from "@/components/records/PlayersView";
import { publicMetadata } from "@/lib/seo";

export const generateMetadata = () => publicMetadata("players");

export default function Page() {
  return <PlayersView />;
}
