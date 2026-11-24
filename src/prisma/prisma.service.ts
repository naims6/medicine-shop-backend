import { Injectable } from '@nestjs/common';
import { createDbClient, DbClient } from './db.js';

@Injectable()
export class PrismaService {
  public readonly client: DbClient = createDbClient();

  get user() {
    return this.client.orm.public.User;
  }

  get medicine() {
    return this.client.orm.public.Medicine;
  }

  get medicineBatch() {
    return this.client.orm.public.MedicineBatch;
  }

  get sale() {
    return this.client.orm.public.Sale;
  }

  get saleItem() {
    return this.client.orm.public.SaleItem;
  }
}
