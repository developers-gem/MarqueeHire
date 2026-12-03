'use client';
import { createContext, useContext } from 'react';

/** Site settings, menus, consent… (CMS bootstrap), provided once by the root layout. */
export const SiteContext = createContext(null);
export const useSite = () => useContext(SiteContext);
/** Absolute site URL (canonical links, sharing) from the layout. */
export const SiteUrlContext = createContext('');
export const useSiteUrl = () => useContext(SiteUrlContext);
