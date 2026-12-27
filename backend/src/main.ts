import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const compression = require('compression');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const session = require('express-session');
import { json } from 'express';
import { AppModule } from '@/app.module';
import { env } from '@/config';

const FIELD_LABELS: Record<string, string> = {
  phone: 'Phone number',
  email: 'Email address',
  name: 'Name',
  mobileNumber: 'Mobile number',
  studentPhone: 'Phone number',
};

function formatValidationError(error: ValidationError): string {
  if (error.constraints) {
    const constraints = Object.values(error.constraints);
    const label = FIELD_LABELS[error.property] ?? error.property;
    const msg = constraints[0] ?? 'Invalid value';
    return msg.replace(error.property, label);
  }
  if (error.children?.length) {
    return formatValidationError(error.children[0]);
  }
  return `Invalid value for ${error.property}`;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(
    json({
      limit: '5mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString();
      },
    }),
  );
  app.use(helmet());
  app.use(compression());
  app.use(
    session({
      secret: env.JWT_SECRET,
      resave: false,
      saveUninitialized: false,
      cookie: { secure: env.NODE_ENV === 'production', httpOnly: true, sameSite: 'lax', maxAge: 600000 },
    }),
  );
  app.enableCors({ origin: env.APP_URL, credentials: true });
  app.setGlobalPrefix(env.API_PREFIX);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors: ValidationError[]) => {
        const messages = errors.map(formatValidationError);
        return new BadRequestException(messages);
      },
    }),
  );

  const swagger = new DocumentBuilder()
    .setTitle('KalaiArangam API')
    .setDescription('Multi-tenant ERP platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger));

  await app.listen(env.PORT);
  console.log(`API running at http://localhost:${env.PORT}/${env.API_PREFIX}`);
  console.log(`Swagger docs at http://localhost:${env.PORT}/docs`);
}


bootstrap();
