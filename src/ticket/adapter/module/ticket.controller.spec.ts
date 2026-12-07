import { TicketController } from './ticket.controller';
import { ITicketService } from '../../app/module';

describe('TicketController personal history', () => {
  it('fetches tickets for the authenticated account', async () => {
    const page = {
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    };
    const ticketService = {
      fetchAll: jest.fn().mockResolvedValue(page),
    } as unknown as ITicketService;
    const controller = new TicketController(ticketService);
    const query = { page: 1, limit: 20 };

    await controller.mine({ account: { id: 'customer-id' } }, query);

    expect(ticketService.fetchAll).toHaveBeenCalledWith(
      query,
      'customer-id',
    );
  });
});
