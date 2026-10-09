import { hashPassword } from "@repo/auth/crypto";
import { redirect } from "next/navigation";

const Page = async () => {
    // Redirect to /dashboard
    return redirect("/dashboard");
};

export default Page;
