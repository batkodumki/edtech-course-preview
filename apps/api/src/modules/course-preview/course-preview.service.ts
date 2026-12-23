import {
  type CoursePreviewDto,
  type PreviewLessonDto,
  type PreviewModuleDto,
} from '@edtech/shared';
import { Injectable } from '@nestjs/common';

import { notFound } from '../../common/http/not-found';
import { type AuthUser } from '../../common/types/auth-user';
import { isCourseVisible } from '../catalog/course-visibility';
import { type CourseEntity } from '../catalog/entities/course.entity';
import {
  toCoursePreviewDto,
  toPreviewLessonDto,
  toPreviewModuleDto,
} from './course-preview.mapper';
import { CoursePreviewRepository } from './course-preview.repository';

/** Course preview: same visibility as the course details page, missing or hidden -> 404. */
@Injectable()
export class CoursePreviewService {
  constructor(private readonly repository: CoursePreviewRepository) {}

  async getCourse(user: AuthUser, courseId: string): Promise<CoursePreviewDto> {
    const course = await this.visibleCourse(user, courseId);
    return toCoursePreviewDto(course, await this.repository.courseStats(course.id));
  }

  async listModules(user: AuthUser, courseId: string): Promise<PreviewModuleDto[]> {
    const course = await this.visibleCourse(user, courseId);
    const modules = await this.repository.findModules(course.id);
    return Promise.all(
      modules.map(async (module) =>
        toPreviewModuleDto(module, await this.repository.moduleStats(module.id)),
      ),
    );
  }

  async listLessons(user: AuthUser, courseId: string): Promise<PreviewLessonDto[]> {
    const course = await this.visibleCourse(user, courseId);
    const lessons = await this.repository.findLessons(course.id);
    return lessons.map((lesson, index) =>
      toPreviewLessonDto({ lesson, nextLessonId: lessons[index + 1]?.id ?? null }),
    );
  }

  async getLesson(user: AuthUser, courseId: string, lessonId: string): Promise<PreviewLessonDto> {
    const course = await this.visibleCourse(user, courseId);
    const found = await this.repository.findLesson(course.id, lessonId);
    if (!found) throw notFound('Lesson');
    return toPreviewLessonDto(found);
  }

  private async visibleCourse(user: AuthUser, courseId: string): Promise<CourseEntity> {
    const course = await this.repository.findCourse(courseId);
    if (!course || !isCourseVisible(user, course)) throw notFound('Course');
    return course;
  }
}
