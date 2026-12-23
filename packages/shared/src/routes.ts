/**
 * Route patterns with `:param` placeholders. The api uses them in controllers,
 * the web uses `API_ROUTES` (builders) to produce concrete URLs.
 */
export const API_ROUTE_PATTERNS = {
  health: '/health',
  auth: {
    login: '/auth/login',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    me: '/auth/me',
  },
  courses: {
    list: '/courses',
    details: '/courses/:id',
    enroll: '/courses/:id/enrollments',
    liveSessions: '/courses/:id/live-sessions',
    report: '/courses/:id/report',
    students: '/courses/:id/students',
    activity: '/courses/:id/activity',
    announcements: '/courses/:id/announcements',
    preview: '/courses/:id/preview',
    previewModules: '/courses/:id/preview/modules',
    previewLessons: '/courses/:id/preview/lessons',
    previewLesson: '/courses/:id/preview/lessons/:lessonId',
  },
  me: {
    enrollments: '/me/enrollments',
    courseEnrollment: '/me/enrollments/:courseId',
    notifications: '/me/notifications',
    notificationsRead: '/me/notifications/read',
    notificationsUnreadCount: '/me/notifications/unread-count',
  },
  lessons: {
    details: '/lessons/:id',
    progress: '/lessons/:id/progress',
  },
  liveSessions: {
    join: '/live-sessions/:id/join',
  },
} as const;

const enc = encodeURIComponent;

/** Concrete URL builders (relative to the api base URL). */
export const API_ROUTES = {
  health: API_ROUTE_PATTERNS.health,
  auth: {
    login: API_ROUTE_PATTERNS.auth.login,
    refresh: API_ROUTE_PATTERNS.auth.refresh,
    logout: API_ROUTE_PATTERNS.auth.logout,
    me: API_ROUTE_PATTERNS.auth.me,
  },
  courses: {
    list: API_ROUTE_PATTERNS.courses.list,
    details: (id: string) => `/courses/${enc(id)}`,
    enroll: (id: string) => `/courses/${enc(id)}/enrollments`,
    liveSessions: (id: string) => `/courses/${enc(id)}/live-sessions`,
    report: (id: string) => `/courses/${enc(id)}/report`,
    students: (id: string) => `/courses/${enc(id)}/students`,
    activity: (id: string) => `/courses/${enc(id)}/activity`,
    announcements: (id: string) => `/courses/${enc(id)}/announcements`,
    preview: (id: string) => `/courses/${enc(id)}/preview`,
    previewModules: (id: string) => `/courses/${enc(id)}/preview/modules`,
    previewLessons: (id: string) => `/courses/${enc(id)}/preview/lessons`,
    previewLesson: (id: string, lessonId: string) =>
      `/courses/${enc(id)}/preview/lessons/${enc(lessonId)}`,
  },
  me: {
    enrollments: API_ROUTE_PATTERNS.me.enrollments,
    courseEnrollment: (courseId: string) => `/me/enrollments/${enc(courseId)}`,
    notifications: API_ROUTE_PATTERNS.me.notifications,
    notificationsRead: API_ROUTE_PATTERNS.me.notificationsRead,
    notificationsUnreadCount: API_ROUTE_PATTERNS.me.notificationsUnreadCount,
  },
  lessons: {
    details: (id: string) => `/lessons/${enc(id)}`,
    progress: (id: string) => `/lessons/${enc(id)}/progress`,
  },
  liveSessions: {
    join: (id: string) => `/live-sessions/${enc(id)}/join`,
  },
} as const;
