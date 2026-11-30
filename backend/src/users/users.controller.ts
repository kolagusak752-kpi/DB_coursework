import {
  Body,
  Controller,
  Post,
} from '@nestjs/common';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post("create")
  create(
    @Body() body: { nickname: string; email: string; hashed_password: string },
  ) {
    return this.usersService.create(body);
  }
}
