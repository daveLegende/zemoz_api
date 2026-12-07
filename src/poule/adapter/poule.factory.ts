import { Team } from "../../team/domain";
import { TeamFactory } from "../../team/adapter/team.factory";
import { ICreatePouleDTO, IUpdatePouleDTO } from "../app/dto";
import { Poule } from "../domain";

export abstract class PouleFactory {
    static async create(data: ICreatePouleDTO, teams: Team[]): Promise<Poule> {
        const poule = new Poule();

        poule.name = data.name;
        poule.equipes = teams;

        return poule;
    }

    static update(poule: Poule, data: IUpdatePouleDTO, teams?: Team[]): Poule {
        poule.name = data.name ?? poule.name;
        poule.equipes = teams ?? poule.equipes;
    
        return poule;
      }
    
      static getPoule(poule: Poule): Poule {
        if (poule) {
          return {
            id: poule.id,
            name: poule.name,
              equipes: poule.equipes?.map((team) => {
                  const mappedTeam = TeamFactory.getTeam(team);
                  delete mappedTeam.poule;
                  return mappedTeam;
              }),
            createdAt: poule.createdAt,
            updatedAt: poule.updatedAt,
            deletedAt: poule.deletedAt
          };
        }
      }
}