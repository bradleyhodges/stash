import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
    title: "Ambulance WA API",
    description: "API service for Ambulance WA.",
};

export default function Page() {
    return redirect("http://localhost:7588");
}
