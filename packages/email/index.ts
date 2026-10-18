import { Resend } from "resend";
import { keys } from "./keys";

const resend = new Resend(keys().RESEND_TOKEN);
