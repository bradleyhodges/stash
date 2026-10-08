// cache the random ids
const randomIds = new Map<string, string>();

export function useId(instanceName?: string) {
    // Check if we have already generated an id for this instance
    if (instanceName && randomIds.has(instanceName)) {
        return randomIds.get(instanceName);
    }

    // Generate a new id
    const id = `v${Math.random().toString(36).substring(2, 15)}`;

    // Cache the id
    if (instanceName) randomIds.set(instanceName, id);

    // Return the id
    return id;
}
