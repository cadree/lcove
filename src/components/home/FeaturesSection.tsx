import { motion } from "framer-motion";
import { revealMotion } from "@/lib/reveal";
import { Link } from "react-router-dom";
import { Users, FolderKanban, Calendar, Coins, Store, Music, Handshake, Radio, Megaphone } from "lucide-react";

const features = [
  {
    icon: Users,
    title: "Modular Profiles",
    description: "Build your creative identity with customizable blocks — portfolio, store, events, music, and more.",
    link: "/profile",
  },
  {
    icon: FolderKanban,
    title: "Project Calls",
    description: "Structured collaboration. Post roles, find talent, build together. No mass DMs.",
    link: "/projects",
  },
  {
    icon: Calendar,
    title: "Community Calendar",
    description: "Discover local events, workshops, and gatherings. City-first, always.",
    link: "/calendar",
  },
  {
    icon: Radio,
    title: "Live Streaming",
    description: "Go live with DJ sets, art sessions, film premieres, and virtual events.",
    link: "/live",
  },
  {
    icon: Handshake,
    title: "Partners",
    description: "Studios, venues, and businesses offering exclusive benefits to Ether members.",
    link: "/partners",
  },
  {
    icon: Coins,
    title: "LC Credits",
    description: "Earn through contribution, not popularity. Credits unlock access, priority, and tools.",
    link: "/wallet",
  },
  {
    icon: Store,
    title: "Creative Stores",
    description: "Sell services, products, and digital goods directly from your profile.",
    link: "/mall",
  },
  {
    icon: Megaphone,
    title: "Community Updates",
    description: "Stay in the loop with announcements, spotlights, and fund transparency reports.",
    link: "/community",
  },
];

const FeaturesSection = () => {
  return (
    <section className="py-24 px-6">
      <div className="max-w-6xl mx-auto">
        {/* Section Header */}
        <motion.div
          {...revealMotion({ y: 20, duration: 0.6 })}
          className="text-center mb-16"
        >
          <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-medium text-foreground mb-4">
            Built for Creators, <span className="text-gradient-pink">Not Algorithms</span>
          </h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Every feature serves the community. No follower counts. No engagement bait.
          </p>
        </motion.div>

        {/* Features Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, index) => (
            <motion.div
              key={feature.title}
              {...revealMotion({ y: 20, delay: index * 0.1 })}
            >
              <Link to={feature.link} className="block h-full">
                <div className="glass-strong rounded-2xl p-6 hover:bg-accent/30 transition-all duration-300 group h-full cursor-pointer">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
                    <feature.icon className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-display text-xl font-medium text-foreground mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default FeaturesSection;
