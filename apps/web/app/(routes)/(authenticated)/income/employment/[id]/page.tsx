import { RecordPage } from "@/app/components/wealth/records/record-page";

export { metadata } from "../../page";

export default async function Page({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;

    return <RecordPage kind="employment" id={id} />;
}
