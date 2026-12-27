import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/database';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async searchStudents(query: string) {
    const students = await this.prisma.student.findMany({
      where: {
        name: {
          contains: query,
          mode: 'insensitive',
        },
      },
      take: 20,
    });

    return {
      data: students.map((student) => ({
        id: student.id,
        label: student.name,
        subtitle: student.email,
      })),
    };
  }

  async searchLeads(query: string) {
    const leads = await this.prisma.lead.findMany({
      where: {
        name: {
          contains: query,
          mode: 'insensitive',
        },
      },
      take: 20,
    });

    return {
      data: leads.map((lead) => ({
        id: lead.id,
        label: lead.name,
        subtitle: lead.email,
      })),
    };
  }

  async searchBatches(query: string) {
    const batches = await this.prisma.batch.findMany({
      where: {
        name: {
          contains: query,
          mode: 'insensitive',
        },
      },
      take: 20,
    });

    return {
      data: batches.map((batch) => ({
        id: batch.id,
        label: batch.name,
          subtitle: batch.code ?? "",

      })),
    };
  }

  async searchTrainers(query: string) {
    const trainers = await this.prisma.user.findMany({
      where: {
        name: {
          contains: query,
          mode: 'insensitive',
        },
      },
      take: 20,
    });

    return {
      data: trainers.map((trainer) => ({
        id: trainer.id,
        label: trainer.name,
        subtitle: trainer.email,
      })),
    };
  }

  async globalSearch(query: string) {
    const [students, leads, batches, trainers] = await Promise.all([
      this.prisma.student.findMany({
        where: {
          name: {
            contains: query,
            mode: 'insensitive',
          },
        },
        take: 20,
      }),
      this.prisma.lead.findMany({
        where: {
          name: {
            contains: query,
            mode: 'insensitive',
          },
        },
        take: 20,
      }),
      this.prisma.batch.findMany({
        where: {
          name: {
            contains: query,
            mode: 'insensitive',
          },
        },
        take: 20,
      }),
      this.prisma.user.findMany({
        where: {
          name: {
            contains: query,
            mode: 'insensitive',
          },
        },
        take: 20,
      }),
    ]);

    return {
      data: {
        students: students.map((student) => ({
          id: student.id,
          label: student.name,
          subtitle: student.email,
        })),
        leads: leads.map((lead) => ({
          id: lead.id,
          label: lead.name,
          subtitle: lead.email,
        })),
        batches: batches.map((batch) => ({
          id: batch.id,
          label: batch.name,
          subtitle: batch.code ?? "",
        })),
        trainers: trainers.map((trainer) => ({
          id: trainer.id,
          label: trainer.name,
          subtitle: trainer.email,
        })),
      },
    };
  }
}