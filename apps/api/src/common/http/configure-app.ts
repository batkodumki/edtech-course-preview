import { type INestApplication } from '@nestjs/common';
import compression from 'compression';

import { ApiExceptionFilter } from '../filters/api-exception.filter';
import { createValidationPipe } from '../validation/validation-pipe';

/** Global pipes and filters shared by `main.ts` and e2e tests. Guards are registered in AppModule. */
export function configureApp(app: INestApplication, webOrigin: string): INestApplication {
  app.use(compression());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableCors({
    origin: webOrigin.split(',').map((origin) => origin.trim()),
    credentials: true,
  });
  app.enableShutdownHooks();
  return app;
}
