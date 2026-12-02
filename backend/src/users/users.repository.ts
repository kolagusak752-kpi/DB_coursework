import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: { nickname: string; email: string; hashed_password: string }) {
    return this.prisma.user.create({
      data: {
        nickname: dto.nickname,
        email: dto.email,
        hashed_password: dto.hashed_password,
      },
    });
  }
}
