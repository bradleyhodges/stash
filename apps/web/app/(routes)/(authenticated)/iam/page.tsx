import { redirect } from "next/navigation";

const Page = async () => {
    return redirect("/iam/overview");
};

export default Page;
