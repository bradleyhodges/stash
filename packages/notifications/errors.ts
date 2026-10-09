/** Safe errors may be returned to authenticated settings clients. */
export class NotificationError extends Error {
    constructor(
        message: string,
        public readonly status = 400,
    ) {
        super(message);
    }
}
