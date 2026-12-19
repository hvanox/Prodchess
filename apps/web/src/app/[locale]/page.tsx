import { Hero } from "@/components/home/Hero";
import { Modes } from "@/components/home/Modes";
import { LeadersPanel, LivePanel } from "@/components/home/Panels";
import { Stats } from "@/components/home/Stats";
import { Enter } from "@/components/motion/Enter";
import styles from "@/components/home/Home.module.css";

export default function Home() {
  return (
    <div className={`wrap ${styles.page}`}>
      <Enter>
        <Hero />
        <Stats />
      </Enter>
      <Modes />
      <div className={styles.panels}>
        <LivePanel />
        <LeadersPanel />
      </div>
    </div>
  );
}
