import { LessonType, type PreviewLessonDto } from '@edtech/shared';
import { ChevronDown, FileText, HelpCircle, PlayCircle } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { renderLesson } from './markdown';

const LESSON_ICON = {
  [LessonType.Video]: PlayCircle,
  [LessonType.Text]: FileText,
  [LessonType.Quiz]: HelpCircle,
} as const;

export function LessonPreview({ lesson }: { lesson: PreviewLessonDto }) {
  const [expanded, setExpanded] = useState(false);
  const html = useMemo(() => renderLesson(lesson.content, expanded), [lesson.content, expanded]);
  const Icon = LESSON_ICON[lesson.type];
  const contentId = `lesson-${lesson.id}`;

  return (
    <li className="px-5 py-4">
      <div className="flex items-center gap-3">
        <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-4" aria-hidden />
        </span>
        <h3 className="min-w-0 flex-1 font-medium">{lesson.title}</h3>
        <span className="text-muted-foreground text-xs tabular-nums">{lesson.durationMin} min</span>
      </div>
      <div
        id={contentId}
        className="lesson-markdown mt-3 pl-11 text-sm"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <div className="pl-11">
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 has-[>svg]:px-0"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : 'Read the full lesson'}
          <ChevronDown
            className={cn('transition-transform', expanded && 'rotate-180')}
            aria-hidden
          />
        </Button>
      </div>
    </li>
  );
}
