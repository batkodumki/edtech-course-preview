import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CourseEntity } from '../catalog/entities/course.entity';
import { LessonEntity } from '../catalog/entities/lesson.entity';
import { ModuleEntity } from '../catalog/entities/module.entity';

export interface CourseOutlineStats {
  moduleCount: number;
  lessonCount: number;
  durationMin: number;
  firstLessonId: string | null;
}

export interface ModuleStats {
  lessonCount: number;
  durationMin: number;
}

export interface LessonWithNext {
  lesson: LessonEntity;
  nextLessonId: string | null;
}

/** Query code of the course preview module. */
@Injectable()
export class CoursePreviewRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  findCourse(id: string): Promise<CourseEntity | null> {
    return this.dataSource
      .getRepository(CourseEntity)
      .findOne({ where: { id }, relations: { instructor: true } });
  }

  async courseStats(courseId: string): Promise<CourseOutlineStats> {
    const [row] = (await this.dataSource.query(
      `SELECT (SELECT COUNT(*) FROM modules WHERE course_id = $1)::int AS "moduleCount",
              COUNT(l.id)::int AS "lessonCount",
              COALESCE(SUM(l.duration_min), 0)::int AS "durationMin",
              (array_agg(l.id ORDER BY m.position, l.position))[1] AS "firstLessonId"
       FROM modules m
       JOIN lessons l ON l.module_id = m.id
       WHERE m.course_id = $1`,
      [courseId],
    )) as CourseOutlineStats[];
    return row ?? { moduleCount: 0, lessonCount: 0, durationMin: 0, firstLessonId: null };
  }

  findModules(courseId: string): Promise<ModuleEntity[]> {
    return this.dataSource
      .getRepository(ModuleEntity)
      .find({ where: { courseId }, order: { position: 'ASC' } });
  }

  async moduleStats(moduleId: string): Promise<ModuleStats> {
    const row = await this.dataSource
      .getRepository(LessonEntity)
      .createQueryBuilder('lesson')
      .select('COUNT(lesson.id)::int', 'lessonCount')
      .addSelect('COALESCE(SUM(lesson.durationMin), 0)::int', 'durationMin')
      .where('lesson.moduleId = :moduleId', { moduleId })
      .getRawOne<ModuleStats>();
    return row ?? { lessonCount: 0, durationMin: 0 };
  }

  findLessons(courseId: string): Promise<LessonEntity[]> {
    return this.dataSource
      .getRepository(LessonEntity)
      .createQueryBuilder('lesson')
      .innerJoin('lesson.module', 'module')
      .where('module.courseId = :courseId', { courseId })
      .orderBy('module.position', 'ASC')
      .addOrderBy('lesson.position', 'ASC')
      .getMany();
  }

  /** A lesson of the course and the id of the lesson after it in course order. */
  async findLesson(courseId: string, lessonId: string): Promise<LessonWithNext | null> {
    const [order] = (await this.dataSource.query(
      `SELECT id, next_id AS "nextLessonId"
       FROM (
         SELECT l.id, LEAD(l.id) OVER (ORDER BY m.position, l.position) AS next_id
         FROM lessons l
         JOIN modules m ON m.id = l.module_id
         WHERE m.course_id = $1
       ) ordered
       WHERE id = $2`,
      [courseId, lessonId],
    )) as { id: string; nextLessonId: string | null }[];
    if (!order) return null;

    const lesson = await this.dataSource.getRepository(LessonEntity).findOneBy({ id: order.id });
    return lesson ? { lesson, nextLessonId: order.nextLessonId } : null;
  }
}
