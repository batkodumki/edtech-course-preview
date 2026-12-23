import {
  ACCESS,
  API_ROUTE_PATTERNS,
  type CoursePreviewDto,
  type PreviewLessonDto,
  type PreviewModuleDto,
} from '@edtech/shared';
import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { type AuthUser } from '../../common/types/auth-user';
import { CoursePreviewService } from './course-preview.service';

const routes = API_ROUTE_PATTERNS.courses;

@Controller()
export class CoursePreviewController {
  constructor(private readonly preview: CoursePreviewService) {}

  @Roles(ACCESS.coursePreview.view)
  @Get(routes.preview)
  course(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) courseId: string,
  ): Promise<CoursePreviewDto> {
    return this.preview.getCourse(user, courseId);
  }

  @Roles(ACCESS.coursePreview.view)
  @Get(routes.previewModules)
  modules(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) courseId: string,
  ): Promise<PreviewModuleDto[]> {
    return this.preview.listModules(user, courseId);
  }

  @Roles(ACCESS.coursePreview.view)
  @Get(routes.previewLessons)
  lessons(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) courseId: string,
  ): Promise<PreviewLessonDto[]> {
    return this.preview.listLessons(user, courseId);
  }

  @Roles(ACCESS.coursePreview.view)
  @Get(routes.previewLesson)
  lesson(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) courseId: string,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<PreviewLessonDto> {
    return this.preview.getLesson(user, courseId, lessonId);
  }
}
