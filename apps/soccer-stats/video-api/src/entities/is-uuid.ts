const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Postgres fails on anything else where it expects an id. */
export const isUuid = (id: string): boolean => UUID.test(id);
