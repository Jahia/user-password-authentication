type ApiPackages = {exported: string[]; imported: string[]};

describe('Packaging of the UPA API module', () => {
    it('Should not import the packages it exports, so that it never uses the classes of another installed version', () => {
        cy.executeGroovy('groovy/apiPackages.groovy').then((result: string) => {
            const {exported, imported}: ApiPackages = JSON.parse(result);
            expect(exported).to.deep.equal(['org.jahia.modules.upa.mfa', 'org.jahia.modules.upa.mfa.gql']);
            expect(imported, 'packages of Jahia').to.include('org.jahia.services.content');
            expect(imported.filter(name => exported.includes(name)), 'own packages').to.be.empty;
        });
    });
});
