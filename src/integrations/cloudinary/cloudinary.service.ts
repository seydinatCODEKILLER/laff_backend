import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';

@Injectable()
export class CloudinaryService {
  constructor(config: ConfigService) {
    cloudinary.config({
      cloud_name: config.getOrThrow<string>('CLOUDINARY_CLOUD_NAME'),
      api_key: config.getOrThrow<string>('CLOUDINARY_API_KEY'),
      api_secret: config.getOrThrow<string>('CLOUDINARY_API_SECRET'),
      secure: true,
    });
  }

  uploadImage(buffer: Buffer, folder: string) {
    return new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder,
            resource_type: 'image',
            transformation: { width: 512, height: 512, crop: 'limit' },
          },
          (error, result) =>
            result
              ? resolve(result)
              : reject(new Error(error?.message ?? "Échec de l'envoi")),
        )
        .end(buffer);
    });
  }

  delete(publicId: string) {
    return cloudinary.uploader.destroy(publicId);
  }

  uploadDocument(buffer: Buffer) {
    return new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder: 'laff/documents',
            type: 'authenticated',
            resource_type: 'image',
          },
          (error, result) =>
            result
              ? resolve(result)
              : reject(new Error(error?.message ?? "Échec de l'envoi")),
        )
        .end(buffer);
    });
  }

  documentUrl(publicId: string, format: string) {
    return cloudinary.utils.private_download_url(publicId, format, {
      resource_type: 'image',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });
  }

  deleteDocument(publicId: string) {
    return cloudinary.uploader.destroy(publicId, {
      type: 'authenticated',
      invalidate: true,
    });
  }
}
