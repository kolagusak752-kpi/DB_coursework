import { Injectable} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client'
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.userCreateInput) {
    return this.prisma.user.create({
      data
    });
  }
  async findUserByEmail(email: string) {
    return await this.prisma.user.findUnique({where: {email}})
  }

  async findUserByNick(nickname: string) {
    return await this.prisma.user.findUnique({where: {nickname}})
  }
}
