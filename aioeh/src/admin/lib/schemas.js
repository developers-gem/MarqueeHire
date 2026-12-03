import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from './api.js';
/** Editor schemas (sections, collections, settings) generated server-side from the shared Zod contracts. */
export const useSchemas = () => useQuery({ queryKey: ['schemas'], queryFn: () => api.get('/schemas').then(unwrap), staleTime: Infinity });
