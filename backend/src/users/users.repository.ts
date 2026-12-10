import { Injectable} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client'
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  async create(data: Prisma.userCreateInput) {
    return this.prisma.user.create({
      data,
      omit : {
        hashed_password: true
      }
    });
  }
  async findUserById(userId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).user.findUnique({
      where: { id: userId },
      select: { id: true, status: true },
    });
  }

  async findUserByEmail(email: string) {
    return await this.prisma.user.findUnique({where: {email}})
  }

  async findUserByNick(nickname: string) {
    return await this.prisma.user.findUnique({where: {nickname}})
  }
}
