import "server-only";

import { RedbarkClient } from "@repo/redbark";
import { keys } from "@repo/redbark/keys";

export const useRedbark = () => {
    const env = keys();

    return new RedbarkClient({
        apiKey: env.REDBARK_API_KEY,
        baseUrl: env.REDBARK_API_BASE_URL,
    });
};
