import { Resend } from "resend";

import { keys } from "./keys";

const _resend = new Resend(keys().RESEND_TOKEN);
