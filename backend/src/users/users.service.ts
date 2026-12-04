import {ConflictException, Injectable} from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { CreateUserDto } from './dto/user.dto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}
    async create(dto: CreateUserDto) {

    dto.email = dto.email.trim().toLowerCase()

    await this.checkCreateUserData(dto)
    const {password, ...userData} = dto 
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await this.usersRepository.create({
      ...userData,
      hashed_password: hashedPassword
    })
    return user
    }

    private async checkCreateUserData(dto: CreateUserDto) {
      const [userByEmail, userByNick] = await Promise.all([
      this.usersRepository.findUserByEmail(dto.email),
      this.usersRepository.findUserByNick(dto.nickname)
    ])
    if(userByEmail) {
      throw new ConflictException("Користувач з такою поштой вже існує")
    }
    if(userByNick) {
      throw new ConflictException("Користувач з таким нікнеймом вже існує")
    }
    }
}
