import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEventDto } from './create-event.dto';

describe('event scheduling input', () => {
  const templateId = '11111111-1111-4111-8111-111111111111';

  function check(eventDate: string, timeZone = 'Asia/Amman') {
    return validate(plainToInstance(CreateEventDto, { templateId, eventTitle: 'Event', eventDate, timeZone }));
  }

  it.each(['2027-01-02T00:30:00+03:00', '2027-01-01T21:30:00.000Z'])(
    'accepts the explicit instant %s',
    async eventDate => expect(await check(eventDate)).toEqual([]),
  );

  it.each(['2027-01-02', '2027-01-02T00:30:00', '2027-02-29T18:15:00+03:00', '2027-01-02T18:15:00+25:00'])(
    'rejects the ambiguous or invalid event date %s',
    async eventDate => expect(await check(eventDate)).toEqual([
      expect.objectContaining({ property: 'eventDate' }),
    ]),
  );

  it('requires a named venue timezone when one is supplied', async () => {
    await expect(check('2027-01-02T00:30:00+03:00', '+03:00')).resolves.toEqual([
      expect.objectContaining({ property: 'timeZone' }),
    ]);
  });
});
