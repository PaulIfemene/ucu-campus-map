import React from "react";
import {
  Bath,
  BookOpen,
  Briefcase,
  Building2,
  Car,
  Church,
  Dumbbell,
  GraduationCap,
  Landmark,
  MapPin,
  Shield,
  Trash2,
  Trees,
  Trophy,
  Utensils,
  Wifi,
} from "lucide-react";

interface TagIconProps {
  name?: string;
  size?: number;
  className?: string;
}

export const TagIcon: React.FC<TagIconProps> = ({ name, size = 15, className }) => {
  const props = { size, strokeWidth: 2.1, className };
  switch (name) {
    case "landmark":
      return <Landmark {...props} />;
    case "graduation-cap":
      return <GraduationCap {...props} />;
    case "briefcase":
      return <Briefcase {...props} />;
    case "book-open":
      return <BookOpen {...props} />;
    case "building-2":
      return <Building2 {...props} />;
    case "church":
      return <Church {...props} />;
    case "utensils":
      return <Utensils {...props} />;
    case "bath":
      return <Bath {...props} />;
    case "trees":
      return <Trees {...props} />;
    case "wifi":
      return <Wifi {...props} />;
    case "car":
      return <Car {...props} />;
    case "trophy":
      return <Trophy {...props} />;
    case "dumbbell":
      return <Dumbbell {...props} />;
    case "shield":
      return <Shield {...props} />;
    case "trash-2":
      return <Trash2 {...props} />;
    default:
      return <MapPin {...props} />;
  }
};
