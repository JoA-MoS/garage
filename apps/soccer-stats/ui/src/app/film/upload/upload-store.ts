import { Upload } from 'tus-js-client';

export const isUploadPossible = typeof Upload === 'function';
