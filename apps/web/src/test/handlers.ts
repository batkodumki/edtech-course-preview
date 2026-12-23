import {
  ACCESS,
  AnnouncementState,
  API_ROUTE_PATTERNS,
  canAccess,
  CourseStatus,
  EnrollmentStatus,
  LiveSessionStatus,
  NOTIFICATION_FEED,
  NotificationType,
  PAGINATION,
  ProgressState,
  Role,
  type AnnouncementDto,
  type ApiError,
  type CourseDetailsDto,
  type CourseDto,
  type CreateAnnouncementRequest,
  type CourseReportDto,
  type CoursePreviewDto,
  type CourseStudentDto,
  type JoinLiveSessionResponse,
  type LessonDto,
  type LiveSessionDto,
  type LoginRequest,
  type LoginResponse,
  type MarkNotificationsReadRequest,
  type NotificationDto,
  type NotificationFeedDto,
  type Paginated,
  type PreviewLessonDto,
  type PreviewModuleDto,
  type RefreshRequest,
  type UpdateProgressRequest,
  type UnreadCountDto,
  type UpdateProgressResponse,
} from '@edtech/shared';
import { http, HttpResponse } from 'msw';

import { API_URL } from '@/lib/env';
import {
  db,
  issueTokens,
  toEnrollmentDto,
  toMe,
  type DbAnnouncement,
  type DbEnrollment,
  type DbNotification,
  type DbUser,
} from '@/test/db';

/**
 * MSW mock of the api, built from the shared contract: paths from `API_ROUTE_PATTERNS`,
 * role checks from `ACCESS`, bodies typed with shared DTOs. Mirrors Overview 3.5.
 */

export const url = (pattern: string) => `${API_URL}${pattern}`;

/** Every request answered with 403 (the web must never trigger one). */
export const forbiddenRequests: string[] = [];

function error(statusCode: number, err: string, message: string): Response {
  return HttpResponse.json<ApiError>({ statusCode, error: err, message }, { status: statusCode });
}

const unauthorized = () => error(401, 'Unauthorized', 'Unauthorized');
const notFound = (what: string) => error(404, 'Not Found', `${what} not found`);

type AuthResult = { user: DbUser } | { response: Response };

function authenticate(request: Request, allowed: readonly Role[]): AuthResult {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const userId = db.accessTokens.get(token);
  const user = db.users.find((u) => u.id === userId);
  if (!user) return { response: unauthorized() };
  if (!canAccess(user.role, allowed)) {
    forbiddenRequests.push(`${request.method} ${new URL(request.url).pathname}`);
    return { response: error(403, 'Forbidden', 'Forbidden resource') };
  }
  return { user };
}

function paginate<T>(items: T[], requestUrl: string): Paginated<T> {
  const params = new URL(requestUrl).searchParams;
  const page = Math.max(1, Number(params.get('page')) || PAGINATION.defaultPage);
  const pageSize = Math.min(
    PAGINATION.maxPageSize,
    Number(params.get('pageSize')) || PAGINATION.defaultPageSize,
  );
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: items.length,
    totalPages: Math.ceil(items.length / pageSize),
  };
}

function isVisible(user: DbUser, course: CourseDetailsDto): boolean {
  if (user.role === Role.Admin) return true;
  if (course.status === CourseStatus.Published) return true;
  return user.role === Role.Instructor && course.instructor.id === user.id;
}

function activeEnrollment(userId: string, courseId: string): DbEnrollment | undefined {
  return db.enrollments.find(
    (e) =>
      e.userId === userId && e.courseId === courseId && e.status !== EnrollmentStatus.Cancelled,
  );
}

/** Same rule as the api: admin, owner instructor, or student with an active enrollment. */
function hasCourseAccess(user: DbUser, course: CourseDetailsDto): boolean {
  if (user.role === Role.Admin) return true;
  if (user.role === Role.Instructor) return course.instructor.id === user.id;
  return activeEnrollment(user.id, course.id) !== undefined;
}

function toCourseDto({ modules: _modules, ...course }: CourseDetailsDto): CourseDto {
  return course;
}

function recalculate(enrollment: DbEnrollment): void {
  const dto = toEnrollmentDto(enrollment);
  if (dto.progress.ratio >= 1) {
    enrollment.status = EnrollmentStatus.Completed;
    enrollment.completedAt ??= new Date().toISOString();
  } else {
    enrollment.status = EnrollmentStatus.Active;
    enrollment.completedAt = null;
  }
}

function notify(userId: string, courseId: string, type: NotificationType): void {
  const course = db.courses.find((c) => c.id === courseId);
  db.notifications.push({
    id: `n-${db.notifications.length + 1}`,
    userId,
    type,
    courseId,
    courseTitle: course?.title ?? '',
    createdAt: new Date().toISOString(),
    readAt: null,
  });
}

/** Feed order: newest first, ties by id (same as the api). */
function compareFeed(a: DbNotification, b: DbNotification): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

function toNotificationDto({ userId: _userId, ...notification }: DbNotification): NotificationDto {
  return { ...notification, cursor: notification.id };
}

function notificationsOf(userId: string): DbNotification[] {
  return db.notifications.filter((n) => n.userId === userId).sort(compareFeed);
}

/** Same state rule as the api, evaluated at the moment of the request. */
function toAnnouncementDto(announcement: DbAnnouncement): AnnouncementDto {
  const now = Date.now();
  const expired = announcement.expiresAt !== null && Date.parse(announcement.expiresAt) <= now;
  const state =
    Date.parse(announcement.publishAt) > now
      ? AnnouncementState.Scheduled
      : expired
        ? AnnouncementState.Expired
        : AnnouncementState.Active;
  return { ...announcement, state };
}

const R = API_ROUTE_PATTERNS;

export const handlers = [
  http.post(url(R.auth.login), async ({ request }) => {
    const body = (await request.json()) as LoginRequest;
    const user = db.users.find((u) => u.email === body.email && u.password === body.password);
    if (!user) return error(401, 'Unauthorized', 'Invalid email or password');
    const tokens = issueTokens(user.id);
    return HttpResponse.json<LoginResponse>({
      ...tokens,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: toMe(user),
    });
  }),

  http.post(url(R.auth.refresh), async ({ request }) => {
    const { refreshToken } = (await request.json()) as RefreshRequest;
    const userId = db.refreshTokens.get(refreshToken);
    if (!userId) return error(401, 'Unauthorized', 'Invalid or expired refresh token');
    db.refreshTokens.delete(refreshToken); // rotation
    return HttpResponse.json({ ...issueTokens(userId), tokenType: 'Bearer', expiresIn: 900 });
  }),

  http.post(url(R.auth.logout), async ({ request }) => {
    const auth = authenticate(request, ACCESS.auth.logout);
    if ('response' in auth) return auth.response;
    const { refreshToken } = (await request.json()) as RefreshRequest;
    db.refreshTokens.delete(refreshToken);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(url(R.auth.me), ({ request }) => {
    const auth = authenticate(request, ACCESS.auth.me);
    if ('response' in auth) return auth.response;
    return HttpResponse.json(toMe(auth.user));
  }),

  http.get(url(R.courses.list), ({ request }) => {
    const auth = authenticate(request, ACCESS.courses.list);
    if ('response' in auth) return auth.response;
    const params = new URL(request.url).searchParams;
    const q = params.get('q')?.toLowerCase();
    const status = params.get('status');
    const items = db.courses
      .filter((c) => isVisible(auth.user, c))
      .filter((c) => !q || `${c.title} ${c.description}`.toLowerCase().includes(q))
      .filter((c) => !status || c.status === status)
      .map(toCourseDto);
    return HttpResponse.json(paginate(items, request.url));
  }),

  http.get(url(R.courses.details), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.courses.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !isVisible(auth.user, course)) return notFound('Course');
    return HttpResponse.json(course);
  }),

  http.post(url(R.courses.enroll), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.enrollments.create);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || course.status !== CourseStatus.Published) return notFound('Course');
    const existing = db.enrollments.find(
      (e) => e.userId === auth.user.id && e.courseId === course.id,
    );
    if (existing) return HttpResponse.json(toEnrollmentDto(existing), { status: 200 });
    const enrollment: DbEnrollment = {
      id: `e-${auth.user.id}-${course.id}`,
      userId: auth.user.id,
      courseId: course.id,
      status: EnrollmentStatus.Active,
      enrolledAt: new Date().toISOString(),
      completedAt: null,
    };
    db.enrollments.push(enrollment);
    notify(auth.user.id, course.id, NotificationType.Enrolled);
    return HttpResponse.json(toEnrollmentDto(enrollment), { status: 201 });
  }),

  http.get(url(R.me.enrollments), ({ request }) => {
    const auth = authenticate(request, ACCESS.enrollments.listMine);
    if ('response' in auth) return auth.response;
    const items = db.enrollments
      .filter((e) => e.userId === auth.user.id)
      .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt))
      .map(toEnrollmentDto);
    return HttpResponse.json(paginate(items, request.url));
  }),

  http.get(url(R.me.courseEnrollment), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.enrollments.viewMine);
    if ('response' in auth) return auth.response;
    const enrollment = db.enrollments.find(
      (e) => e.userId === auth.user.id && e.courseId === params.courseId,
    );
    return HttpResponse.json({ enrollment: enrollment ? toEnrollmentDto(enrollment) : null });
  }),

  http.get(url(R.lessons.details), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.lessons.view);
    if ('response' in auth) return auth.response;
    const lesson = db.lessons.find((l) => l.id === params.id);
    const course = db.courses.find((c) => c.id === lesson?.courseId);
    if (!lesson || !course || !hasCourseAccess(auth.user, course)) return notFound('Lesson');
    const enrollment =
      auth.user.role === Role.Student ? activeEnrollment(auth.user.id, course.id) : undefined;
    const progressState = enrollment
      ? (db.progress.get(`${enrollment.id}:${lesson.id}`) ?? ProgressState.NotStarted)
      : null;
    return HttpResponse.json<LessonDto>({ ...lesson, progressState });
  }),

  http.put(url(R.lessons.progress), async ({ request, params }) => {
    const auth = authenticate(request, ACCESS.lessons.updateProgress);
    if ('response' in auth) return auth.response;
    const lesson = db.lessons.find((l) => l.id === params.id);
    const enrollment = lesson ? activeEnrollment(auth.user.id, lesson.courseId) : undefined;
    if (!lesson || !enrollment) return notFound('Lesson');
    const { state } = (await request.json()) as UpdateProgressRequest;
    db.progress.set(`${enrollment.id}:${lesson.id}`, state);
    const wasCompleted = enrollment.status === EnrollmentStatus.Completed;
    recalculate(enrollment);
    if (!wasCompleted && enrollment.status === EnrollmentStatus.Completed) {
      notify(auth.user.id, enrollment.courseId, NotificationType.CourseCompleted);
    }
    return HttpResponse.json<UpdateProgressResponse>({
      progress: {
        lessonId: lesson.id,
        state,
        completedAt: state === ProgressState.Completed ? new Date().toISOString() : null,
      },
      enrollment: toEnrollmentDto(enrollment),
    });
  }),

  http.get(url(R.me.notifications), ({ request }) => {
    const auth = authenticate(request, ACCESS.notifications.list);
    if ('response' in auth) return auth.response;
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get('limit')) || NOTIFICATION_FEED.defaultLimit;
    const all = notificationsOf(auth.user.id);
    const after = params.get('after');
    const before = params.get('before');
    let items: DbNotification[];
    if (after) {
      const index = all.findIndex((n) => n.id === after);
      items = all.slice(Math.max(0, index - limit), Math.max(0, index));
    } else {
      const start = before ? all.findIndex((n) => n.id === before) + 1 : 0;
      items = all.slice(start, start + limit + 1);
    }
    const hasMore = !after && items.length > limit;
    return HttpResponse.json<NotificationFeedDto>({
      items: items.slice(0, limit).map(toNotificationDto),
      hasMore,
    });
  }),

  http.get(url(R.me.notificationsUnreadCount), ({ request }) => {
    const auth = authenticate(request, ACCESS.notifications.list);
    if ('response' in auth) return auth.response;
    const count = notificationsOf(auth.user.id).filter((n) => n.readAt === null).length;
    return HttpResponse.json<UnreadCountDto>({ count });
  }),

  http.post(url(R.me.notificationsRead), async ({ request }) => {
    const auth = authenticate(request, ACCESS.notifications.markRead);
    if ('response' in auth) return auth.response;
    const { upTo } = (await request.json()) as MarkNotificationsReadRequest;
    const all = notificationsOf(auth.user.id);
    const index = all.findIndex((n) => n.id === upTo);
    for (const n of index < 0 ? [] : all.slice(index)) n.readAt ??= new Date().toISOString();
    return HttpResponse.json<UnreadCountDto>({
      count: all.filter((n) => n.readAt === null).length,
    });
  }),

  http.get(url(R.courses.liveSessions), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.liveSessions.list);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !hasCourseAccess(auth.user, course)) return notFound('Course');
    const items = db.liveSessions
      .filter((s) => s.courseId === course.id)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((s): LiveSessionDto => ({
        ...s,
        attended: db.attendance.has(`${s.id}:${auth.user.id}`),
        attendeeCount: [...db.attendance].filter((key) => key.startsWith(`${s.id}:`)).length,
      }));
    return HttpResponse.json(paginate(items, request.url));
  }),

  http.get(url(R.courses.announcements), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.announcements.list);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !hasCourseAccess(auth.user, course)) return notFound('Course');
    const items = db.announcements
      .filter((a) => a.courseId === course.id)
      .map(toAnnouncementDto)
      .filter((a) => auth.user.role !== Role.Student || a.state === AnnouncementState.Active)
      .sort((a, b) => b.publishAt.localeCompare(a.publishAt));
    return HttpResponse.json(paginate(items, request.url));
  }),

  http.post(url(R.courses.announcements), async ({ request, params }) => {
    const auth = authenticate(request, ACCESS.announcements.create);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !hasCourseAccess(auth.user, course)) return notFound('Course');
    const body = (await request.json()) as CreateAnnouncementRequest;
    const now = new Date().toISOString();
    const announcement: DbAnnouncement = {
      id: `an-${db.announcements.length + 1}`,
      courseId: course.id,
      title: body.title,
      body: body.body,
      publishAt: body.publishAt ?? now,
      expiresAt: body.expiresAt ?? null,
      createdAt: now,
    };
    db.announcements.push(announcement);
    return HttpResponse.json(toAnnouncementDto(announcement), { status: 201 });
  }),

  http.post(url(R.liveSessions.join), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.liveSessions.join);
    if ('response' in auth) return auth.response;
    const session = db.liveSessions.find((s) => s.id === params.id);
    const course = db.courses.find((c) => c.id === session?.courseId);
    if (!session || !course || !hasCourseAccess(auth.user, course)) {
      return notFound('Live session');
    }
    if (
      session.status === LiveSessionStatus.Completed ||
      session.status === LiveSessionStatus.Cancelled
    ) {
      return error(409, 'Conflict', `Live session is ${session.status} and cannot be joined`);
    }
    db.attendance.add(`${session.id}:${auth.user.id}`);
    return HttpResponse.json<JoinLiveSessionResponse>({
      sessionId: session.id,
      joinUrl: `https://live.example.test/rooms/${session.id}`,
      joinedAt: new Date().toISOString(),
    });
  }),

  http.get(url(R.courses.report), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.reports.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !hasCourseAccess(auth.user, course)) return notFound('Course');
    const enrollments = db.enrollments
      .filter((e) => e.courseId === course.id && e.status !== EnrollmentStatus.Cancelled)
      .map(toEnrollmentDto);
    const enrolledCount = enrollments.length;
    return HttpResponse.json<CourseReportDto>({
      courseId: course.id,
      courseTitle: course.title,
      enrolledCount,
      completedCount: enrollments.filter((e) => e.status === EnrollmentStatus.Completed).length,
      averageProgress: enrolledCount
        ? enrollments.reduce((sum, e) => sum + e.progress.ratio, 0) / enrolledCount
        : 0,
      liveSessions: db.liveSessions
        .filter((s) => s.courseId === course.id)
        .map((s) => {
          const attendeeCount = enrollments.filter((e) =>
            db.attendance.has(`${s.id}:${db.enrollments.find((x) => x.id === e.id)?.userId}`),
          ).length;
          return {
            sessionId: s.id,
            title: s.title,
            startsAt: s.startsAt,
            endsAt: s.endsAt,
            status: s.status,
            attendeeCount,
            attendanceRate: enrolledCount ? attendeeCount / enrolledCount : 0,
          };
        }),
    });
  }),

  http.get(url(R.courses.students), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.roster.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !hasCourseAccess(auth.user, course)) return notFound('Course');
    const q = new URL(request.url).searchParams.get('q')?.toLowerCase() ?? '';
    const lessons = db.lessons.filter((l) => l.courseId === course.id);
    const sessions = db.liveSessions.filter((s) => s.courseId === course.id);
    const students = db.enrollments
      .filter((e) => e.courseId === course.id && e.status !== EnrollmentStatus.Cancelled)
      .map((e): CourseStudentDto => {
        const user = db.users.find((u) => u.id === e.userId);
        if (!user) throw new Error(`Unknown user ${e.userId}`);
        return {
          userId: user.id,
          fullName: user.fullName,
          email: user.email,
          status: e.status,
          enrolledAt: e.enrolledAt,
          progress: toEnrollmentDto(e).progress,
          attendedSessions: sessions.filter((s) => db.attendance.has(`${s.id}:${user.id}`)).length,
          lessons: lessons.map((l) => ({
            lessonId: l.id,
            title: l.title,
            state: db.progress.get(`${e.id}:${l.id}`) ?? ProgressState.NotStarted,
            completedAt: null,
          })),
        };
      })
      .filter((s) => !q || s.fullName.toLowerCase().includes(q) || s.email.includes(q))
      .sort((a, b) => a.progress.ratio - b.progress.ratio || a.userId.localeCompare(b.userId));
    return HttpResponse.json<Paginated<CourseStudentDto>>(paginate(students, request.url));
  }),

  http.get(url(R.courses.preview), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.coursePreview.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !isVisible(auth.user, course)) return notFound('Course');
    const lessons = db.lessons.filter((l) => l.courseId === course.id);
    return HttpResponse.json<CoursePreviewDto>({
      id: course.id,
      title: course.title,
      description: course.description,
      status: course.status,
      instructor: course.instructor,
      moduleCount: course.modules.length,
      lessonCount: lessons.length,
      durationMin: lessons.reduce((n, l) => n + l.durationMin, 0),
      firstLessonId: lessons[0]?.id ?? null,
    });
  }),

  http.get(url(R.courses.previewModules), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.coursePreview.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !isVisible(auth.user, course)) return notFound('Course');
    return HttpResponse.json<PreviewModuleDto[]>(
      course.modules.map((m) => {
        const lessons = db.lessons.filter((l) => l.moduleId === m.id);
        return {
          id: m.id,
          title: m.title,
          position: m.position,
          lessonCount: lessons.length,
          durationMin: lessons.reduce((n, l) => n + l.durationMin, 0),
        };
      }),
    );
  }),

  http.get(url(R.courses.previewLessons), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.coursePreview.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !isVisible(auth.user, course)) return notFound('Course');
    const lessons = db.lessons.filter((l) => l.courseId === course.id);
    return HttpResponse.json<PreviewLessonDto[]>(
      lessons.map((lesson, index) => ({
        id: lesson.id,
        moduleId: lesson.moduleId,
        title: lesson.title,
        type: lesson.type,
        position: lesson.position,
        durationMin: lesson.durationMin,
        content: lesson.content,
        nextLessonId: lessons[index + 1]?.id ?? null,
      })),
    );
  }),

  http.get(url(R.courses.previewLesson), ({ request, params }) => {
    const auth = authenticate(request, ACCESS.coursePreview.view);
    if ('response' in auth) return auth.response;
    const course = db.courses.find((c) => c.id === params.id);
    if (!course || !isVisible(auth.user, course)) return notFound('Course');
    const lessons = db.lessons.filter((l) => l.courseId === course.id);
    const index = lessons.findIndex((l) => l.id === params.lessonId);
    const lesson = lessons[index];
    if (!lesson) return notFound('Lesson');
    return HttpResponse.json<PreviewLessonDto>({
      id: lesson.id,
      moduleId: lesson.moduleId,
      title: lesson.title,
      type: lesson.type,
      position: lesson.position,
      durationMin: lesson.durationMin,
      content: lesson.content,
      nextLessonId: lessons[index + 1]?.id ?? null,
    });
  }),
];
