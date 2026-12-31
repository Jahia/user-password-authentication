import groovy.json.JsonOutput
import org.jahia.osgi.FrameworkService
import org.osgi.framework.Bundle
import org.osgi.framework.namespace.PackageNamespace
import org.osgi.framework.wiring.BundleRevision

def namespace = PackageNamespace.PACKAGE_NAMESPACE
def bundle = FrameworkService.bundleContext.bundles.find {
    it.symbolicName == 'user-password-authentication-api' && it.state == Bundle.ACTIVE
}
def revision = bundle.adapt(BundleRevision)
def exported = revision.getDeclaredCapabilities(namespace).collect { it.attributes[namespace] }
def filters = revision.getDeclaredRequirements(namespace).collect { it.directives['filter'] }
def imported = filters.collect { (it =~ /osgi\.wiring\.package=([\w.]+)/)[0][1] }

setResult(JsonOutput.toJson([exported: exported.sort(), imported: imported.sort()]))
