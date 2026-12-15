import { plainToInstance } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsInt()
  PORT: number = 3000;

  @IsUrl({ require_tld: false })
  FRONTEND_URL: string;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET: string;

  @IsString()
  @IsNotEmpty()
  CLOUDINARY_CLOUD_NAME: string;

  @IsString()
  @IsNotEmpty()
  CLOUDINARY_API_KEY: string;

  @IsString()
  @IsNotEmpty()
  CLOUDINARY_API_SECRET: string;

  @IsInt()
  @Min(0)
  @Max(100)
  LAFF_COMMISSION_PERCENT: number = 20;

  @IsString()
  @IsNotEmpty()
  MAIL_HOST!: string;

  @IsInt()
  MAIL_PORT!: number;

  @IsEmail()
  MAIL_USER!: string;

  @IsString()
  @IsNotEmpty()
  MAIL_PASSWORD!: string;
}

export function validateEnv(config: Record<string, unknown>) {
  const env = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) throw new Error(errors.toString());
  return env;
}
