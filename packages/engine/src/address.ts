/**
 * Whether a picture may be shown from here: another https site or this one. It loads in every
 * player's browser, so it may not reach into their own network.
 */
export const showable = (address: string) => /^(https:\/\/|\/(?!\/))/.test(address);
