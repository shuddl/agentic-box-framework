export { default as FileUploader } from './FileUploader';
export type { FileUploaderProps } from './FileUploader';

// Re-export shared types so consumers can import from the feature root.
export type {
  UploadedFile,
  StorageFile,
  UploadResponse,
  ListFilesResponse,
  GetFileResponse,
  DeleteFileResponse,
  StorageErrorResponse,
} from '../shared/types';
export { MAX_UPLOAD_SIZE_MB, DEFAULT_ACCEPTED_TYPES } from '../shared/types';
