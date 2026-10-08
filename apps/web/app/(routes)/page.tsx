import { hashPassword } from "@repo/auth/crypto";
import { redirect } from "next/navigation";

const Page = async () => {
    const passwordHash = await hashPassword(
        "jEfJ^.!#bG=oM)a#5b1wci_rZn]wBn6Yz^r4?kVF1Z?2,:+%b]15]xLv?N4XeD,x!0a^Cp+uv",
    );
    console.log(passwordHash);

    // Redirect to /dashboard
    return redirect("/dashboard");
};

export default Page;
