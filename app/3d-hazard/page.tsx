import { redirect } from "next/navigation";

export const metadata = {
  title: "Peta Monev | WasspadaApp",
};

export default function ThreeDHazardPage() {
  redirect("/live-map");
}
