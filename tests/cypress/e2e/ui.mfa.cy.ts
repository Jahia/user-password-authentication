import {createUser, deleteSite, deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {jfaker, BrowserHelper} from '@jahia/cypress';
import {EmailFactorStep, LoginStep} from './pages';
import {
    assertCookiesMatch,
    assertCurrentUser,
    assertIsLoggedIn, assertIsNotLoggedIn,
    AuthenticationProps,
    createSiteWithLoginPage,
    createUserForMFA,
    deleteAllEmails,
    generateWrongCode,
    getLoginPageURL,
    getVerificationCode,
    I18N,
    installMFAConfig,
    updateSiteLoginPageProps
} from './utils';

const SITE_KEY = 'sample-ui';
const I18N_LOCALES = I18N.locales[I18N.defaultLanguage as keyof typeof I18N.locales];
const FACTOR_TYPE = 'email_code';
const CODE_LENGTH = 6;
const MAX_INVALID_ATTEMPTS = 3;
const TIME_BEFORE_NEXT_CODE_MS = 3000;
const SUSPENSION_TIME_MS = 5000;
const VALID_REDIRECT_URLS = [
    {redirectPathname: `/sites/${SITE_KEY}/otherPage.html`, expectedPathname: `/sites/${SITE_KEY}/otherPage.html`, description: 'Absolute URL, same site, no parameter'},
    {redirectPathname: `/sites/${SITE_KEY}/otherPage.html`, redirectSearch: '?param=test', expectedPathname: `/sites/${SITE_KEY}/otherPage.html`, description: 'Absolute URL, same site, with parameter'},
    {redirectPathname: '/sites/otherSite/otherPage.html', redirectSearch: '?param=test', expectedPathname: '/sites/otherSite/otherPage.html', description: 'Absolute URL, different site, with parameter'},
    {redirectPathname: '/my/other/page', redirectSearch: '?param=test', expectedPathname: '/my/other/page', description: 'Absolute URL, not a site, with parameter'},
    {redirectPathname: 'otherPage.html', redirectSearch: '?param=test', expectedPathname: '/otherPage.html', description: 'Relative URL, with parameter'},
    {redirectPathname: Cypress.env('JAHIA_URL') + '/sample.html', expectedPathname: '/sample.html', description: 'Same domain (with protocol)'}
];
const PROHIBITED_REDIRECT_URLS = [
    {redirectPathname: `//sites/${SITE_KEY}/otherPage.html`, expectedPathname: '/jahia/dashboard', description: 'Starting with \'//\''},
    // eslint-disable-next-line no-script-url
    {redirectPathname: 'javascript:alert(\'XSS attack\')', expectedPathname: '/jahia/dashboard', description: 'XSS attack using the \'javascript:\' protocol'},
    {redirectPathname: 'javascript%3Aalert%28%27XSS%20attack%27%29', expectedPathname: '/jahia/dashboard', description: 'XSS attack using the \'javascript:\' protocol (URL encoded)'},
    {redirectPathname: 'data:text/html,<script>alert(\'XSS\')</script>', expectedPathname: '/jahia/dashboard', description: 'XSS attack using the \'data:\' protocol'},
    {redirectPathname: 'http://otherdomain.com/fake.html', expectedPathname: '/jahia/dashboard', description: 'External site (http)'},
    {redirectPathname: 'https://otherdomain.com/fake.html', expectedPathname: '/jahia/dashboard', description: 'External site (https)'}
];

describe('Tests for the UI module', () => {
    let username: string;
    let password: string;
    let email: string;

    /**
     * Tests a successful redirect to the given redirectParam after completing the MFA flow.
     * @param {string} redirectParam the redirect parameter to use in the login URL
     * @param {string} expectedPathname the expected pathname after successful authentication
     * @param {string} expectedSearch the expected search/query string (optional)
     * @return {void}
     */
    const testSuccessfulRedirect = (redirectParam: string, expectedPathname: string, expectedSearch?: string): void => {
        const loginPageURL = getLoginPageURL(SITE_KEY);
        cy.visit(`${loginPageURL}?redirect=${redirectParam}`);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Build the full expected URL for interception
            const expectedPath = expectedPathname + (expectedSearch || '');
            let interceptUrl: string;
            if (expectedPath.startsWith('http://') || expectedPath.startsWith('https://')) {
                interceptUrl = expectedPath;
            } else {
                interceptUrl = `${Cypress.env('JAHIA_URL')}${expectedPath[0] === '/' ? '' : '/'}${expectedPath}`;
            }

            // Intercept the redirect to the expected page, to validate it actually happens
            cy.intercept('GET', interceptUrl).as('expectedRedirect');

            EmailFactorStep.submitVerificationCode(code);

            // Wait for the expected redirect to complete FIRST - this ensures navigation has finished
            cy.wait('@expectedRedirect');

            // Now validate the URL after navigation is complete
            EmailFactorStep.assertRedirectedFromLoginPage(loginPageURL);

            // Validate pathname and search separately
            cy.location('pathname').should('eq', expectedPathname);
            if (expectedSearch) {
                cy.location('search').should('eq', expectedSearch);
            }
        });
    };

    before(() => {
        createSiteWithLoginPage(SITE_KEY);
    });

    beforeEach(() => {
        installMFAConfig('sample-ui.yml'); // Tests might change the MFA config
        username = jfaker.internet.username();
        password = jfaker.internet.password();
        email = jfaker.internet.email();
        createUserForMFA(username, password, email);
        deleteAllEmails(); // Sanity cleanup
    });

    afterEach(() => {
        deleteUser(username);
        deleteAllEmails();
    });

    after(() => {
        deleteSite(SITE_KEY);
    });

    it('Should skip the second factor (email) when no factor is configured', () => {
        installMFAConfig('sample-ui-no-factors.yml');

        LoginStep.triggerRedirect(SITE_KEY);

        // Validate UI content on the login step
        LoginStep.assertContentMatches();

        // Directly logged in
        LoginStep.login(username, password);

        EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
        assertIsLoggedIn(username);
    });

    it('Should be authenticated when the browser autofills the credentials without firing any input event', () => {
        installMFAConfig('sample-ui-no-factors.yml');

        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.loginWithAutofill(username, password);

        LoginStep.assertRedirectedFromLoginPage(SITE_KEY);
        assertIsLoggedIn(username);
    });

    it('Should be authenticated when following all the MFA steps and have the correct props (labels, HTMLs)', () => {
        LoginStep.triggerRedirect(SITE_KEY);

        // Validate UI content on the login step
        LoginStep.assertContentMatches();

        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Validate UI content on the email factor step
            EmailFactorStep.assertHeaderTitleMatches();
            EmailFactorStep.assertContentMatches();

            // Proceed with verification
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
        });
    });

    it('Should be authenticated when EMAIL_FACTOR becomes disabled in the middle of the flow', () => {
        LoginStep.triggerRedirect(SITE_KEY);

        // Validate UI content on the login step
        LoginStep.assertContentMatches();

        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();

        // Disable EMAIL_FACTOR in the middle of the flow
        installMFAConfig('sample-ui-no-factors.yml');

        getVerificationCode(email).then(code => {
            // Validate UI content on the email factor step
            EmailFactorStep.assertHeaderTitleMatches();
            EmailFactorStep.assertContentMatches();

            // Proceed with verification
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
        });
    });

    it('Should have the correct props (labels, HTMLs) after a full update in English', () => {
        const siteKey = 'full-update-site';
        createSiteWithLoginPage(siteKey);
        installMFAConfig('full-update-site.yml');

        // Change all props:
        const newProps: AuthenticationProps = {
            loginEmailFieldLabel: 'Custom email label',
            loginPasswordFieldLabel: 'Custom pwd label',
            loginSubmitButtonLabel: 'Custom login label',
            loginBelowPasswordFieldHtml: '<i>Sample below password</i>',
            loginAdditionalActionHtml: '<b>login additional action</b>',
            emailCodeVerificationFieldLabel: 'Custom code label',
            emailCodeVerificationSubmitButtonLabel: 'Custom verify label',
            emailCodeVerificationAdditionalActionHtml: '<b>email code verification additional action</b>',
            emailCodeVerificationAdditionalActionResendLabel: 'Custom resend label'
        };
        updateSiteLoginPageProps(siteKey, newProps);

        // Login step:
        LoginStep.triggerRedirect(siteKey);
        LoginStep.assertContentMatches({
            emailLabel: newProps.loginEmailFieldLabel,
            passwordLabel: newProps.loginPasswordFieldLabel,
            belowPasswordFieldHtml: newProps.loginBelowPasswordFieldHtml,
            submitButtonLabel: newProps.loginSubmitButtonLabel,
            additionalActionHtml: newProps.loginAdditionalActionHtml
        });
        LoginStep.login(username, password);

        // Email factor step:
        EmailFactorStep.assertContentMatches({
            verificationCodeLabel: newProps.emailCodeVerificationFieldLabel,
            submitButtonLabel: newProps.emailCodeVerificationSubmitButtonLabel,
            additionalActionHtml: newProps.emailCodeVerificationAdditionalActionHtml,
            resendCodeLink: newProps.emailCodeVerificationAdditionalActionResendLabel
        });

        // Cleanup
        deleteSite(siteKey);
    });

    it('Should have the correct props (labels, HTMLs) after a partial update in English', () => {
        const siteKey = 'partial-update-site';
        createSiteWithLoginPage(siteKey);
        installMFAConfig('partial-update-site.yml');

        // Only change a few props:
        const newProps = {
            loginPasswordFieldLabel: 'Custom pwd label',
            loginAdditionalActionHtml: '<b>Sample HTML</b>',
            emailCodeVerificationSubmitButtonLabel: 'Verify code'
        };
        updateSiteLoginPageProps(siteKey, newProps);

        // Login step:
        LoginStep.triggerRedirect(siteKey);
        LoginStep.assertContentMatches({
            passwordLabel: newProps.loginPasswordFieldLabel,
            additionalActionHtml: newProps.loginAdditionalActionHtml
        });
        LoginStep.login(username, password);

        // Email factor step:
        EmailFactorStep.assertContentMatches({submitButtonLabel: newProps.emailCodeVerificationSubmitButtonLabel});

        // Cleanup
        deleteSite(siteKey);
    });

    // BLOCKED BY: https://github.com/Jahia/user-password-authentication/issues/72
    it.skip('Should have the props (labels, HTMLs) matching the locale in the MFA URLs with multi-language site', () => {
        const siteKey = 'multi-language-site';
        const siteLanguage = 'es'; // Spanish
        const additionalLanguage = 'cs'; // Czech
        createSiteWithLoginPage(siteKey, [siteLanguage, additionalLanguage]);

        // Only change a few props:
        const esProps = {
            loginPasswordFieldLabel: 'Password in spanish',
            loginAdditionalActionHtml: '<b>additional action in Spanish</b>',
            emailCodeVerificationSubmitButtonLabel: 'Verify code in Spanish'
        };
        updateSiteLoginPageProps(siteKey, esProps, siteLanguage);

        // ALL properties have to be set for additional languages (the default values are only used for the default language)
        const csProps = {
            loginSubmitButtonLabel: 'Custom login label cs',
            emailCodeVerificationSubmitButtonLabel: 'Verify code in Czech'
        };
        updateSiteLoginPageProps(siteKey, csProps, additionalLanguage);

        // ----------
        // test with default (Spanish) language
        // ----------

        installMFAConfig('multi-language-site-default.yml'); // URL is /sites/multi-language-site/myLoginPage.html
        LoginStep.triggerRedirect(siteKey);
        LoginStep.assertContentMatches({
            passwordLabel: esProps.loginPasswordFieldLabel,
            additionalActionHtml: esProps.loginAdditionalActionHtml
        });
        LoginStep.login(username, password);

        // Email factor step:
        EmailFactorStep.assertHeaderTitleMatches();
        EmailFactorStep.assertContentMatches({submitButtonLabel: esProps.emailCodeVerificationSubmitButtonLabel});
        EmailFactorStep.assertVerificationCodeSentMessage(email);

        // ----------
        // test with additional language (Czech)
        // ----------

        installMFAConfig('multi-language-site-czech.yml'); // URL is /cs/sites/multi-language-site/myLoginPage.html
        LoginStep.triggerRedirect(siteKey, additionalLanguage);

        LoginStep.assertContentMatches({submitButtonLabel: csProps.loginSubmitButtonLabel});
        LoginStep.login(username, password);

        // Email factor step:
        EmailFactorStep.assertHeaderTitleMatches();
        EmailFactorStep.assertContentMatches({submitButtonLabel: csProps.emailCodeVerificationSubmitButtonLabel});
        EmailFactorStep.assertVerificationCodeSentMessage(email);

        // Cleanup
        deleteSite(siteKey);
    });

    describe('Sign-in from the login page of a site in its second language', () => {
        const siteKey = 'second-language-site';
        const languages = ['en', 'fr'];
        const loginPageURL = getLoginPageURL(siteKey, languages[1]);

        // Read in the handler: with no factor, the page leaves for the redirect before cy.wait() yields the request
        let initiateSite: string | undefined;
        const interceptInitiate = (): void => {
            initiateSite = undefined;
            cy.intercept('POST', '**/modules/graphql', req => {
                if (req.body?.variables?.password !== undefined) {
                    initiateSite = req.body.variables.site;
                    req.alias = 'mfaInitiate';
                }
            });
        };

        const signInFromSecondLanguage = (signInUsername: string, signInEmail?: string, url = loginPageURL): void => {
            interceptInitiate();
            cy.logout();
            cy.visit(url);
            LoginStep.login(signInUsername, password);
            cy.wait('@mfaInitiate').then(() => expect(initiateSite).to.eq(siteKey));
            if (signInEmail) {
                LoginStep.selectEmailCodeFactor();
                getVerificationCode(signInEmail).then(code => EmailFactorStep.submitVerificationCode(code));
            }

            LoginStep.assertRedirectedFromLoginPage(siteKey, languages[1]);
            assertCurrentUser(signInUsername);
        };

        const createSiteUser = (siteUsername: string, siteUserEmail: string, userSiteKey = siteKey): void => {
            createUser(siteUsername, password, [
                {name: 'preferredLanguage', value: 'en'},
                {name: 'j:firstName', value: ''},
                {name: 'j:lastName', value: ''},
                {name: 'j:email', value: siteUserEmail}
            ], userSiteKey);
        };

        before(() => {
            createSiteWithLoginPage(siteKey, languages);
            publishAndWaitJobEnding(`/sites/${siteKey}`, languages);
        });

        after(() => {
            deleteSite(siteKey); // Removes the site users with it
        });

        it('Should authenticate a user of the site', () => {
            const siteUsername = jfaker.internet.username({safe: true});
            const siteUserEmail = jfaker.internet.email();
            createSiteUser(siteUsername, siteUserEmail);

            signInFromSecondLanguage(siteUsername, siteUserEmail);
        });

        it('Should authenticate a user of the site from a /cms/render URL', () => {
            const siteUsername = jfaker.internet.username({safe: true});
            const siteUserEmail = jfaker.internet.email();
            createSiteUser(siteUsername, siteUserEmail);

            signInFromSecondLanguage(siteUsername, siteUserEmail, `/cms/render/live${loginPageURL}`);
        });

        it('Should authenticate a user of the site when no factor is configured', () => {
            installMFAConfig('sample-ui-no-factors.yml');
            const siteUsername = jfaker.internet.username({safe: true});
            createSiteUser(siteUsername, jfaker.internet.email());

            signInFromSecondLanguage(siteUsername);
        });

        it('Should authenticate a server user', () => {
            signInFromSecondLanguage(username, email);
        });

        it('Should look the user up in the site of the login page, so a user of another site is not found', () => {
            const otherSiteUsername = jfaker.internet.username({safe: true});
            createSiteUser(otherSiteUsername, jfaker.internet.email(), SITE_KEY);

            interceptInitiate();
            cy.logout();
            cy.visit(loginPageURL);
            LoginStep.login(otherSiteUsername, password);
            cy.wait('@mfaInitiate').then(({response}) => {
                expect(initiateSite).to.eq(siteKey);
                expect(response.body.data.upa.mfaInitiate.session.error.code).to.eq('authentication_failed');
            });
            LoginStep.assertErrorMessage();
        });
    });

    it('Should display an error when an invalid password is entered', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, 'invalidPassword');
        LoginStep.assertErrorMessage(I18N_LOCALES.authentication_failed);
    });

    it('Should display an error when an invalid username is entered', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login('invalidUsername', password);
        LoginStep.assertErrorMessage(I18N_LOCALES.authentication_failed);
    });

    it('Should display an error when an INVALID verification code is entered and authenticate afterwards', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            const wrongCode = generateWrongCode(code);
            EmailFactorStep.submitVerificationCode(wrongCode);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);

            // Now enter the correct code
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
        });
    });

    it('Should not allow valid code to be used twice', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Proceed with verification
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);

            // Reset browser state to be able to re-login and use the same code
            BrowserHelper.resetState();
            // Delete all emails, since the code expects only one email to be present
            deleteAllEmails();

            LoginStep.triggerRedirect(SITE_KEY);
            LoginStep.login(username, password);
            LoginStep.selectEmailCodeFactor();
            getVerificationCode(email).then(newCode => {
                // Use previously received code, which should now be invalid since it was already used
                EmailFactorStep.submitVerificationCode(code);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);

                // Now enter the correct code
                EmailFactorStep.submitVerificationCode(newCode);
                EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
                assertIsLoggedIn(username);
            });
        });
    });

    it('Should be suspended when reaching the limit of INVALID attempts; when restarting the login flow, should remain suspended', () => {
        installMFAConfig('sample-ui-long-suspension.yml');
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            const wrongCode = generateWrongCode(code);

            // Make MAX_INVALID_ATTEMPTS failed verification attempts to trigger suspension
            for (let i = 0; i < MAX_INVALID_ATTEMPTS; i++) {
                EmailFactorStep.submitVerificationCode(wrongCode);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);
            }

            // Confirm the user is suspended
            EmailFactorStep.submitVerificationCode(wrongCode);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES.suspended_user.replace('{{suspensionDurationInHours}}', '27')); // 97200 seconds = 27 hours

            // Restart the login flow
            EmailFactorStep.clickRestartLoginOnSuspension();

            // Should remain suspended
            LoginStep.login(username, password);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES.suspended_user.replace('{{suspensionDurationInHours}}', '27')); // 97200 seconds = 27 hours
        });
    });

    it('Should be suspended when reaching the limit of INVALID attempts and blocked to re-initiate MFA; be able to authenticate when suspension is lifted and flow re-initiated', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            const wrongCode = generateWrongCode(code);

            // Make MAX_INVALID_ATTEMPTS failed verification attempts to trigger suspension
            for (let i = 0; i < MAX_INVALID_ATTEMPTS; i++) {
                EmailFactorStep.submitVerificationCode(wrongCode);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);
            }

            // One more attempt to confirm the user is suspended
            EmailFactorStep.submitVerificationCode(wrongCode);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES.suspended_user.replace('{{suspensionDurationInHours}}', '1'));

            // Restart the login flow and expect suspension message
            EmailFactorStep.clickRestartLoginOnSuspension();
            LoginStep.login(username, password);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES.suspended_user.replace('{{suspensionDurationInHours}}', '1'));

            // Wait for suspension to be lifted
            cy.wait(SUSPENSION_TIME_MS + 1000);
            deleteAllEmails();

            // Restart the login flow and receive a new code
            EmailFactorStep.clickRestartLoginOnSuspension();
            LoginStep.login(username, password);
            LoginStep.selectEmailCodeFactor();
            getVerificationCode(email).then(newCode => {
                // Make sure the two codes are different
                expect(newCode).to.not.equal(code);

                // Make sure no error is present
                EmailFactorStep.assertNoErrors();

                // First enter the old code to check it fails
                EmailFactorStep.submitVerificationCode(code);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);

                // Now enter the correct code and authenticate
                EmailFactorStep.submitVerificationCode(newCode);
                EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
                assertIsLoggedIn(username);
            });
        });
    });

    it('Should be suspended when reaching the limit of INVALID attempts and the suspension duration be displayed', () => {
        installMFAConfig('sample-ui-long-suspension.yml');
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            const wrongCode = generateWrongCode(code);

            // Make MAX_INVALID_ATTEMPTS failed verification attempts to trigger suspension
            for (let i = 0; i < MAX_INVALID_ATTEMPTS; i++) {
                EmailFactorStep.submitVerificationCode(wrongCode);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);
            }

            EmailFactorStep.submitVerificationCode(wrongCode);
            EmailFactorStep.assertErrorMessage(I18N_LOCALES.suspended_user.replace('{{suspensionDurationInHours}}', '27')); // 97200 seconds = 27 hours
        });
    });

    it('Should not allow to use an INCOMPLETE (short) verification code', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Initially, button should be disabled when no code is entered
            EmailFactorStep.assertSubmitButtonDisabled();

            // Test with incrementally shorter codes from 1 to CODE_LENGTH-1
            for (let length = 1; length < CODE_LENGTH; length++) {
                EmailFactorStep.enterVerificationCode(code.slice(0, length));
                EmailFactorStep.assertSubmitButtonDisabled();
            }

            // Now enter the complete code and verify button becomes enabled
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
        });
    });

    it('Should display an error when re-sending code to early, and successfully authenticate afterwards', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            EmailFactorStep.assertVerificationCodeSentMessage(email);

            // Test the resend action: 'prepare.rate_limit_exceeded' error is expected
            EmailFactorStep.resendCode();
            // Build the expected time left string e.g. "[1,2,3]" to be used in Regexp
            // Note: time left can vary depending on execution speed, so we check only the pattern here
            const timeLeft = '[' + Array.from({length: (TIME_BEFORE_NEXT_CODE_MS / 1000)}, (_, i) => i + 1).join(',') + ']';
            EmailFactorStep.assertErrorMessage(new RegExp(
                I18N_LOCALES['prepare.rate_limit_exceeded']
                    .replace('{{factorType}}', FACTOR_TYPE)
                    .replace('{{user}}', username)
                    .replace('{{nextRetryInSeconds}}', timeLeft)
            ));

            // eslint-disable-next-line cypress/no-unnecessary-waiting
            cy.wait(1000);
            // Finally submit the initially received code
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
        });
    });

    it('Should authenticate when using new re-sent code', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();

        getVerificationCode(email).then(firstCode => {
            // Wait for 3 second and ask for a new code
            // eslint-disable-next-line cypress/no-unnecessary-waiting
            cy.wait(3000);
            deleteAllEmails();
            EmailFactorStep.resendCode();
            EmailFactorStep.assertNoErrors();
            EmailFactorStep.assertVerificationCodeSentMessage(email);

            getVerificationCode(email).then(secondCode => {
                // Make sure the two codes are different
                expect(secondCode).to.not.equal(firstCode);

                // First enter the old code to check it fails
                EmailFactorStep.submitVerificationCode(firstCode);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);

                // Now enter the correct code
                EmailFactorStep.submitVerificationCode(secondCode);
                EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
                assertIsLoggedIn(username);
            });
        });
    });

    it('Should authenticate with new session when the flow is restarted', () => {
        LoginStep.triggerRedirect(SITE_KEY);
        LoginStep.login(username, password);
        LoginStep.selectEmailCodeFactor();

        getVerificationCode(email).then(firstCode => {
            deleteAllEmails();

            // Re-start the flow from the beginning
            LoginStep.triggerRedirect(SITE_KEY);
            LoginStep.login(username, password);
            LoginStep.selectEmailCodeFactor();

            // User is still rate-limited even when re-starting the flow
            // Note: time left can vary depending on execution speed, so we check only the pattern here
            const timeLeft = '[1-' + (TIME_BEFORE_NEXT_CODE_MS / 1000) + ']';
            EmailFactorStep.assertErrorMessage(new RegExp(
                I18N_LOCALES['prepare.rate_limit_exceeded']
                    .replace('{{factorType}}', FACTOR_TYPE)
                    .replace('{{user}}', username)
                    .replace('{{nextRetryInSeconds}}', timeLeft)
            ));

            // eslint-disable-next-line cypress/no-unnecessary-waiting
            cy.wait(TIME_BEFORE_NEXT_CODE_MS); // Wait for the rate-limit to expire

            // Re-start the flow from the beginning
            LoginStep.triggerRedirect(SITE_KEY);
            LoginStep.login(username, password);
            LoginStep.selectEmailCodeFactor();
            getVerificationCode(email).then(secondCode => {
                // Make sure the two codes are different
                expect(secondCode).to.not.equal(firstCode);

                // Make sure no error is present
                EmailFactorStep.assertNoErrors();

                // First enter the old code to check it fails
                EmailFactorStep.submitVerificationCode(firstCode);
                EmailFactorStep.assertErrorMessage(I18N_LOCALES['verify.verification_failed']);

                // Now enter the correct code
                EmailFactorStep.submitVerificationCode(secondCode);
                EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
                assertIsLoggedIn(username);
            });
        });
    });

    // Test both URL-encoded and non URL-encoded redirect parameters
    VALID_REDIRECT_URLS.forEach(redirectURL => {
        const redirectParam = redirectURL.redirectPathname + (redirectURL.redirectSearch || '');

        it(`Should be redirected to the provided URL-encoded redirect page (${redirectURL.description})`, () => {
            testSuccessfulRedirect(encodeURIComponent(redirectParam), redirectURL.expectedPathname, redirectURL.redirectSearch);
        });

        it(`Should be redirected to the provided (non URL-encoded) redirect page (${redirectURL.description})`, () => {
            testSuccessfulRedirect(redirectParam, redirectURL.expectedPathname, redirectURL.redirectSearch);
        });
    });

    // Test with prohibited redirect URLS: should always be redirected to root page '/'
    PROHIBITED_REDIRECT_URLS.forEach(redirectURL => {
        it(`Should be redirected to / when a prohibited redirect page is passed (${redirectURL.description})`, () => {
            testSuccessfulRedirect(encodeURIComponent(redirectURL.redirectPathname), redirectURL.expectedPathname);
        });
    });

    it('Should have the "remember me" checked by default', () => {
        LoginStep.triggerRedirect(SITE_KEY, undefined, true);
    });

    it('Should remain authenticated after expiration of the session when "remember me" is checked', () => {
        LoginStep.triggerRedirect(SITE_KEY);

        LoginStep.login(username, password, true);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Proceed with verification
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
            assertCookiesMatch(['JSESSIONID', 'jid']);
            // Log cookies, local and session storage for debugging purposes
            BrowserHelper.logCookies();
            BrowserHelper.logLocalStorage();
            BrowserHelper.logSessionStorage();

            // Simulate closing the browser session
            BrowserHelper.simulateClose();
            assertCookiesMatch(['jid']);

            // Log cookies, local and session storage for debugging purposes
            BrowserHelper.logCookies();
            BrowserHelper.logLocalStorage();
            BrowserHelper.logSessionStorage();

            // The user should be logged in automatically
            assertIsLoggedIn(username);
            assertCookiesMatch(['JSESSIONID', 'jid']);
        });
    });

    it('Should not remember me when "remember me" is unchecked', () => {
        LoginStep.triggerRedirect(SITE_KEY);

        LoginStep.login(username, password, false);
        LoginStep.selectEmailCodeFactor();
        getVerificationCode(email).then(code => {
            // Proceed with verification
            EmailFactorStep.submitVerificationCode(code);
            EmailFactorStep.assertRedirectedFromLoginPage(SITE_KEY);
            assertIsLoggedIn(username);
            assertCookiesMatch(['JSESSIONID']);

            // Simulate closing the browser session
            BrowserHelper.simulateClose();
            assertCookiesMatch([]);

            // The user should remain logged out
            assertIsNotLoggedIn('/sites/sample-ui/myLoginPage.html');
            assertCookiesMatch(['JSESSIONID']); // A new (unauthenticated) session is created, hence the JSESSIONID cookie is set
        });
    });

    // Dummy spec to fail if any errors or warnings appear in the browser console,
    // providing clearer insight into execution and failure reasons.
    // Analysis itself will happen inside jsErrorsLogger module (if one is enabled).
    it('Should ensure errors and warnings absence in browser console', () => {
        cy.log('Analyze console messages');
    });
});
