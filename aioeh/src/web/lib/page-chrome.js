// @ts-check
/** Shared by server and client code: does a page open with a full-bleed image (→ transparent header over it)? */
export const startsWithImage = (blocks = []) => blocks[0]?.type === 'hero' || (blocks[0]?.type === 'pageHeader' && Boolean(blocks[0]?.data?.media));
