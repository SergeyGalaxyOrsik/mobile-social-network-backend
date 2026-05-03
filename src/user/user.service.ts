import { Injectable } from '@nestjs/common';
import { UsersRepository } from './users.repository';

@Injectable()
export class UserService {
  constructor(private readonly users: UsersRepository) {}

  findAll() {
    return this.users.findAll();
  }
}
