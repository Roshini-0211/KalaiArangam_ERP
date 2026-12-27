import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { NotificationService } from '@/app/v1/notification/notification.service';
import { CreateTicketDto, QueryTicketDto, UpdateTicketStatusDto, AddTicketMessageDto } from './dto/support.dto';

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async createTicket(user: AuthenticatedUser, dto: CreateTicketDto) {
    const ticketNo = await this.generateTicketNo();

    const ticket = await this.prisma.supportTicket.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        categoryId: dto.categoryId,
        ticketNo,
        subject: dto.subject,
        description: dto.description,
        priority: (dto.priority as any) ?? 'MEDIUM',
      },
      include: { category: true, user: { select: { id: true, name: true, email: true } } },
    });

    // Notify super admins
    await this.notifyAdmins('New Support Ticket', `Ticket #${ticketNo}: ${dto.subject}`);

    return { message: 'Ticket created successfully', data: ticket };
  }

  async listTickets(user: AuthenticatedUser, query: QueryTicketDto) {
    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    const where: Record<string, unknown> = {};

    // Super admin sees all, regular users see their own
    if (user.role !== 'SUPER_ADMIN') {
      where.userId = user.id;
    }

    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.categoryId) where.categoryId = query.categoryId;

    const [data, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          category: { select: { id: true, name: true } },
          user: { select: { id: true, name: true, email: true } },
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.supportTicket.count({ where }),
    ]);

    return paginate(data, total, page, pageSize);
  }

  async getTicket(user: AuthenticatedUser, id: string) {
    const where: Record<string, unknown> = { id };
    if (user.role !== 'SUPER_ADMIN') {
      where.userId = user.id;
    }

    const ticket = await this.prisma.supportTicket.findFirst({
      where,
      include: {
        category: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, email: true, phone: true } },
        assignee: { select: { id: true, name: true, email: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    return { message: 'Ticket retrieved successfully', data: ticket };
  }

  async addMessage(user: AuthenticatedUser, ticketId: string, dto: AddTicketMessageDto) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: {
        id: ticketId,
        ...(user.role !== 'SUPER_ADMIN' ? { tenantId: user.tenantId } : {}),
      },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (user.role !== 'SUPER_ADMIN' && ticket.userId !== user.id) {
      throw new BadRequestException('You can only reply to your own tickets');
    }

    if (ticket.status === 'CLOSED') {
      throw new BadRequestException('Cannot add messages to a closed ticket');
    }

    const message = await this.prisma.ticketMessage.create({
      data: {
        ticketId,
        senderId: user.id,
        message: dto.message,
        attachments: dto.attachments ? (dto.attachments as any) : undefined,
      },
      include: { sender: { select: { id: true, name: true, role: true } } },
    });

    // If ticket was RESOLVED, reopen it
    if (ticket.status === 'RESOLVED') {
      await this.prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: 'IN_PROGRESS' },
      });
    }

    // Notify the other party
    if (user.role === 'SUPER_ADMIN') {
      // Notify the ticket creator
      await this.notifyUser(ticket.userId!, 'New reply on your ticket', `#${ticket.ticketNo}: ${ticket.subject}`);
    } else {
      // Notify super admins
      await this.notifyAdmins('New ticket reply', `#${ticket.ticketNo}: ${ticket.subject}`);
    }

    return { message: 'Message added successfully', data: message };
  }

  async updateStatus(user: AuthenticatedUser, ticketId: string, dto: UpdateTicketStatusDto) {
    if (user.role !== 'SUPER_ADMIN') {
      throw new BadRequestException('Only super admins can update ticket status');
    }

    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const updateData: Record<string, unknown> = { status: dto.status };

    if (dto.assignedTo) {
      updateData.assignedTo = dto.assignedTo;
    }

    if (dto.status === 'RESOLVED') {
      updateData.resolvedAt = new Date();
    } else if (dto.status === 'CLOSED') {
      updateData.closedAt = new Date();
    }

    await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: updateData,
    });

    // Notify the ticket owner
    await this.notifyUser(ticket.userId!, `Ticket #${ticket.ticketNo} updated`, `Status changed to ${dto.status}`);

    return { message: 'Ticket status updated successfully' };
  }

  async getCategories() {
    const categories = await this.prisma.supportCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return { message: 'Categories retrieved successfully', data: categories };
  }

  async getStats(user: AuthenticatedUser) {
    if (user.role !== 'SUPER_ADMIN') {
      throw new BadRequestException('Only super admins can view support stats');
    }

    const [open, inProgress, resolved, closed, total] = await Promise.all([
      this.prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      this.prisma.supportTicket.count({ where: { status: 'IN_PROGRESS' } }),
      this.prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
      this.prisma.supportTicket.count({ where: { status: 'CLOSED' } }),
      this.prisma.supportTicket.count(),
    ]);

    return {
      message: 'Support stats retrieved',
      data: { open, inProgress, resolved, closed, total },
    };
  }

  private async generateTicketNo(): Promise<string> {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let ticketNo: string;
    let attempts = 0;

    do {
      const random = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * 36)]).join('');
      ticketNo = `TKT-${random}`;
      attempts++;
      if (attempts > 20) {
        throw new BadRequestException('Could not generate a unique ticket number');
      }
    } while (await this.prisma.supportTicket.findUnique({ where: { ticketNo } }));

    return ticketNo;
  }

  private async notifyAdmins(title: string, body: string) {
    try {
      const admins = await this.prisma.user.findMany({
        where: { role: 'SUPER_ADMIN' },
        select: { id: true },
      });

      if (admins.length > 0) {
        await this.notificationService.sendNotification(
          { title, body, userIds: admins.map((a) => a.id) },
          null,
        );
      }
    } catch (error) {
      this.logger.warn(`Failed to notify admins: ${(error as Error).message}`);
    }
  }

  private async notifyUser(userId: string, title: string, body: string) {
    try {
      await this.notificationService.sendNotification(
        { title, body, userIds: [userId] },
        null,
      );
    } catch (error) {
      this.logger.warn(`Failed to notify user: ${(error as Error).message}`);
    }
  }
}
