import {
  API_ROUTES,
  type CoursePreviewDto,
  type PreviewLessonDto,
  type PreviewModuleDto,
} from '@edtech/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

export const coursePreviewKeys = {
  all: (courseId: string) => ['course-preview', courseId] as const,
  course: (courseId: string) => ['course-preview', courseId, 'course'] as const,
  modules: (courseId: string) => ['course-preview', courseId, 'modules'] as const,
  lessons: (courseId: string) => ['course-preview', courseId, 'lessons'] as const,
};

export function useCoursePreview(courseId: string) {
  return useQuery({
    queryKey: coursePreviewKeys.course(courseId),
    queryFn: ({ signal }) =>
      apiClient.get<CoursePreviewDto>(API_ROUTES.courses.preview(courseId), { signal }),
  });
}

export function usePreviewModules(courseId: string | undefined) {
  return useQuery({
    queryKey: coursePreviewKeys.modules(courseId ?? ''),
    queryFn: ({ signal }) =>
      apiClient.get<PreviewModuleDto[]>(API_ROUTES.courses.previewModules(courseId ?? ''), {
        signal,
      }),
    enabled: Boolean(courseId),
  });
}

/** All lessons of the course in course order. */
export function usePreviewLessons(courseId: string) {
  return useQuery({
    queryKey: coursePreviewKeys.lessons(courseId),
    queryFn: ({ signal }) =>
      apiClient.get<PreviewLessonDto[]>(API_ROUTES.courses.previewLessons(courseId), { signal }),
  });
}
