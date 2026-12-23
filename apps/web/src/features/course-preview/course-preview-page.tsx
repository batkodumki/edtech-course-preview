import { type PreviewLessonDto, type PreviewModuleDto } from '@edtech/shared';
import { ArrowLeft, BookOpen, ChevronDown, Clock, Layers, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { PATHS } from '@/app/paths';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { LoadingState } from '@/components/loading-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { useCoursePreview, usePreviewLessons, usePreviewModules } from './api';
import { LessonPreview } from './lesson-preview';
import './lesson-markdown.css';

function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

interface ModuleSectionProps {
  module: PreviewModuleDto;
  lessons: PreviewLessonDto[];
  open: boolean;
  onToggle: () => void;
}

function ModuleSection({ module, lessons, open, onToggle }: ModuleSectionProps) {
  const pending = Math.max(module.lessonCount - lessons.length, 0);
  const bodyId = `module-${module.id}`;
  return (
    <section className="bg-card overflow-hidden rounded-2xl border shadow-sm">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="hover:bg-muted/50 flex w-full items-center gap-4 px-5 py-4 text-left transition-colors"
        >
          <span className="bg-accent text-accent-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums">
            {module.position}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{module.title}</span>
            <span className="text-muted-foreground block text-xs font-normal">
              {module.lessonCount} lessons · {formatMinutes(module.durationMin)}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'text-muted-foreground size-4 shrink-0 transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
      </h2>
      {open && (
        <ul id={bodyId} className="divide-y border-t">
          {lessons.map((lesson) => (
            <LessonPreview key={lesson.id} lesson={lesson} />
          ))}
          {Array.from({ length: pending }, (_, i) => (
            <li key={`pending-${i}`} className="space-y-2 px-5 py-4" aria-hidden>
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-5/6" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CoursePreviewPage() {
  const { id = '' } = useParams();
  const course = useCoursePreview(id);
  const modules = usePreviewModules(course.data?.id);
  const lessons = usePreviewLessons(id);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  if (course.isPending) return <LoadingState label="Loading course preview…" />;
  if (course.isError) {
    return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  }

  const loaded = lessons.data ?? [];
  const lessonsByModule = new Map<string, PreviewLessonDto[]>();
  for (const lesson of loaded) {
    lessonsByModule.set(lesson.moduleId, [...(lessonsByModule.get(lesson.moduleId) ?? []), lesson]);
  }
  const allCollapsed = modules.data !== undefined && collapsed.size === modules.data.length;

  const toggle = (moduleId: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(moduleId)) next.add(moduleId);
      return next;
    });

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            to={PATHS.course(id)}
            className="hover:text-foreground inline-flex items-center gap-1 transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back to course
          </Link>
        }
        title={course.data.title}
        description={
          <div className="space-y-3">
            <p className="inline-flex items-center gap-1.5 text-sm">
              <UserRound className="size-4" aria-hidden />
              by {course.data.instructor.fullName}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="size-4" aria-hidden /> {course.data.moduleCount} modules
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="size-4" aria-hidden /> {course.data.lessonCount} lessons
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" aria-hidden /> {formatMinutes(course.data.durationMin)}
              </span>
            </div>
          </div>
        }
        actions={
          modules.data &&
          modules.data.length > 0 && (
            <Button
              variant="outline"
              onClick={() =>
                setCollapsed(allCollapsed ? new Set() : new Set(modules.data.map((m) => m.id)))
              }
            >
              {allCollapsed ? 'Expand all' : 'Collapse all'}
            </Button>
          )
        }
      />

      <p className="text-muted-foreground mb-8 max-w-3xl leading-relaxed whitespace-pre-line">
        {course.data.description}
      </p>

      {modules.isError && (
        <ErrorState error={modules.error} onRetry={() => void modules.refetch()} />
      )}
      {lessons.isError && (
        <ErrorState
          title="Could not load lessons"
          error={lessons.error}
          onRetry={() => void lessons.refetch()}
        />
      )}
      {modules.isPending ? (
        <LoadingState rows={2} label="Loading modules…" />
      ) : modules.data?.length === 0 ? (
        <EmptyState title="No modules yet" />
      ) : (
        <div className="space-y-3">
          {modules.data?.map((module) => (
            <ModuleSection
              key={module.id}
              module={module}
              lessons={lessonsByModule.get(module.id) ?? []}
              open={!collapsed.has(module.id)}
              onToggle={() => toggle(module.id)}
            />
          ))}
        </div>
      )}
    </>
  );
}
